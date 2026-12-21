-- QA only. Provision three separate roles out of band. Do not grant the service owner/app membership in reviewer roles.
CREATE SCHEMA fi019_v103_review;
REVOKE ALL ON SCHEMA fi019_v103_review FROM PUBLIC;
CREATE DOMAIN fi019_v103_review.digest AS varchar(64) CHECK (VALUE ~ '^[0-9a-f]{64}$');
CREATE TABLE fi019_v103_review.contracts (
 contract_key uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
 identity_hash fi019_v103_review.digest UNIQUE NOT NULL,
 epoch bigint NOT NULL DEFAULT 1 CHECK(epoch>0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE fi019_v103_review.entities(
 entity_key uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
 contract_key uuid NOT NULL REFERENCES fi019_v103_review.contracts,
 kind text NOT NULL CHECK(kind IN ('work','loss')),
 evidence_hash fi019_v103_review.digest NOT NULL,
 UNIQUE(contract_key,kind,evidence_hash)
);
CREATE TABLE fi019_v103_review.fact_events(
 contract_key uuid NOT NULL REFERENCES fi019_v103_review.contracts,
 epoch bigint NOT NULL,
 event_ref text NOT NULL CHECK(length(event_ref) BETWEEN 1 AND 128),
 actor name NOT NULL,
 created_at timestamptz DEFAULT clock_timestamp(),
 PRIMARY KEY(contract_key,epoch),UNIQUE(contract_key,event_ref)
);
CREATE TABLE fi019_v103_review.case_decisions (
  template_hash fi019_v103_review.digest NOT NULL,
  input_hash fi019_v103_review.digest NOT NULL,
  request_hash fi019_v103_review.digest PRIMARY KEY,
  reviewer name NOT NULL DEFAULT current_user,
  record_ref text NOT NULL CHECK (length(record_ref) BETWEEN 1 AND 128),
  status text NOT NULL CHECK (status IN ('qualified','rejected')),
  facts jsonb NOT NULL CHECK (jsonb_typeof(facts)='object'),
  contract_key uuid NOT NULL REFERENCES fi019_v103_review.contracts,
  review_epoch bigint NOT NULL CHECK(review_epoch>0),
  expires_at timestamptz NOT NULL DEFAULT (clock_timestamp()+interval '24 hours'),
  work_key uuid REFERENCES fi019_v103_review.entities,
  loss_key uuid REFERENCES fi019_v103_review.entities,
  UNIQUE(template_hash,input_hash,request_hash)
);
CREATE TABLE fi019_v103_review.snapshots (
  template_hash fi019_v103_review.digest NOT NULL,
  input_hash fi019_v103_review.digest NOT NULL,
  request_hash fi019_v103_review.digest PRIMARY KEY,
  document_hash fi019_v103_review.digest NOT NULL,
  body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(template_hash,input_hash,request_hash,document_hash),
  FOREIGN KEY(template_hash,input_hash,request_hash) REFERENCES fi019_v103_review.case_decisions(template_hash,input_hash,request_hash)
);
CREATE TABLE fi019_v103_review.document_decisions (
  template_hash fi019_v103_review.digest NOT NULL,
  input_hash fi019_v103_review.digest NOT NULL,
  request_hash fi019_v103_review.digest NOT NULL,
  document_hash fi019_v103_review.digest NOT NULL,
  reviewer name NOT NULL DEFAULT current_user,
  record_ref text NOT NULL CHECK (length(record_ref) BETWEEN 1 AND 128),
  status text NOT NULL CHECK (status IN ('approved_for_internal_qa','rejected')),
  PRIMARY KEY(request_hash,document_hash),
  FOREIGN KEY(template_hash,input_hash,request_hash,document_hash) REFERENCES fi019_v103_review.snapshots(template_hash,input_hash,request_hash,document_hash)
);
CREATE TABLE fi019_v103_review.revocations(
 request_hash fi019_v103_review.digest NOT NULL,
 document_hash fi019_v103_review.digest NOT NULL,
 event_ref text NOT NULL CHECK(length(event_ref) BETWEEN 1 AND 128),
 actor name NOT NULL,
 created_at timestamptz DEFAULT clock_timestamp(),
 PRIMARY KEY(request_hash,document_hash),
 FOREIGN KEY(request_hash,document_hash) REFERENCES fi019_v103_review.document_decisions(request_hash,document_hash)
);
CREATE TABLE fi019_v103_review.contract_locks(contract_key uuid PRIMARY KEY);
CREATE TABLE fi019_v103_review.reservations (
  request_hash fi019_v103_review.digest PRIMARY KEY REFERENCES fi019_v103_review.snapshots(request_hash),
  document_hash fi019_v103_review.digest NOT NULL,
  contract_key uuid NOT NULL REFERENCES fi019_v103_review.contract_locks(contract_key),
  price_scope text CHECK (price_scope IN ('order','separate')),
  work_key uuid,
  loss_key uuid,
  amount bigint NOT NULL CHECK (amount>=0),
  principal bigint NOT NULL CHECK(principal BETWEEN 0 AND 9007199254740991),
  interest bigint NOT NULL CHECK(interest BETWEEN 0 AND 9007199254740991),
  loss_amount bigint NOT NULL CHECK(loss_amount BETWEEN 0 AND 9007199254740991),
  price bigint,
  historical_used bigint,
  CHECK(principal+interest+loss_amount+amount>0),
  UNIQUE(contract_key),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(contract_key,loss_key)
);
CREATE INDEX ON fi019_v103_review.reservations(contract_key,work_key);
-- All monetary components independently qualified in integer kopecks; no implicit zero after delivery.
CREATE FUNCTION fi019_v103_review.money_vector(draft jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE k text; v jsonb; outv jsonb='{}'::jsonb; phase text;
BEGIN
 IF jsonb_typeof(draft) IS DISTINCT FROM 'object' THEN RETURN NULL; END IF;
 phase:=draft->>'phase';
 IF phase IS NULL OR phase NOT IN ('before_delivery','after_delivery') THEN RETURN NULL; END IF;
 FOREACH k IN ARRAY ARRAY['balance','penalty','interest','losses'] LOOP
  v:=draft->k;
  IF phase='before_delivery' AND k<>'balance' THEN
   IF v IS NOT NULL AND v IS DISTINCT FROM '0'::jsonb THEN RETURN NULL; END IF;
   v:='0'::jsonb;
  END IF;
  IF jsonb_typeof(v) IS DISTINCT FROM 'number' OR v::text !~ '^(0|[1-9][0-9]{0,15})$' OR (v::text)::numeric>9007199254740991 THEN RETURN NULL; END IF;
  outv:=outv||jsonb_build_object(k,v);
 END LOOP;
 IF (outv->>'balance')::numeric+(outv->>'penalty')::numeric+(outv->>'interest')::numeric+(outv->>'losses')::numeric<=0 THEN RETURN NULL; END IF;
 IF ((outv->>'penalty')::numeric>0)::int+((outv->>'interest')::numeric>0)::int+((outv->>'losses')::numeric>0)::int>1 THEN RETURN NULL; END IF;
 RETURN outv||jsonb_build_object('phase',phase);
END $$;
CREATE FUNCTION fi019_v103_review.stage_snapshot(th text, ih text, rh text, dh text, draft jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $stage$
DECLARE
  q fi019_v103_review.case_decisions%ROWTYPE;
  saved jsonb;
BEGIN
  SELECT * INTO q FROM fi019_v103_review.case_decisions WHERE template_hash=th AND input_hash=ih AND request_hash=rh AND status='qualified';
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM 1 FROM fi019_v103_review.contracts WHERE contract_key=q.contract_key AND epoch=q.review_epoch FOR UPDATE;
  IF NOT FOUND OR q.expires_at<=clock_timestamp() OR jsonb_typeof(draft) IS DISTINCT FROM 'object' OR octet_length(draft::text)>262144
    OR draft->>'status' IS DISTINCT FROM 'draft' OR draft->>'requestHash' IS DISTINCT FROM rh OR draft->>'templateHash' IS DISTINCT FROM th
    OR draft->>'documentHash' IS DISTINCT FROM dh OR draft->>'qualificationRef' IS DISTINCT FROM q.record_ref
    OR fi019_v103_review.money_vector(draft) IS NULL OR fi019_v103_review.money_vector(draft) IS DISTINCT FROM q.facts->'reviewedMoney'
    OR draft->'release' IS DISTINCT FROM 'false'::jsonb OR draft->'sale' IS DISTINCT FROM 'false'::jsonb THEN
    RETURN NULL;
  END IF;
  INSERT INTO fi019_v103_review.snapshots(template_hash,input_hash,request_hash,document_hash,body)
    VALUES(th,ih,rh,dh,draft) ON CONFLICT(request_hash) DO NOTHING;
  SELECT body INTO saved FROM fi019_v103_review.snapshots WHERE template_hash=th AND input_hash=ih AND request_hash=rh AND document_hash=dh;
  RETURN saved;
END
$stage$;
-- V10.1 QA-only, additive migration: reject cross-request overlapping sanctions, even below cap.
CREATE FUNCTION fi019_v103_review.reserve(th text, ih text, rh text, dh text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $reserve$
DECLARE
  q fi019_v103_review.case_decisions%ROWTYPE;
  d fi019_v103_review.document_decisions%ROWTYPE;
  s fi019_v103_review.snapshots%ROWTYPE;
  p bigint; v bigint; used_before bigint; live_used numeric; loss_amount bigint; principal_amount bigint; interest_amount bigint; vector jsonb; scope text; wk uuid; lk uuid;
BEGIN
  SELECT * INTO q FROM fi019_v103_review.case_decisions WHERE template_hash=th AND input_hash=ih AND request_hash=rh AND status='qualified';
  IF NOT FOUND THEN RETURN 'qualification_changed'; END IF;
  PERFORM 1 FROM fi019_v103_review.contracts WHERE contract_key=q.contract_key AND epoch=q.review_epoch FOR UPDATE;
  IF NOT FOUND THEN RETURN 'qualification_stale'; END IF;
  IF q.expires_at<=clock_timestamp() THEN RETURN 'qualification_expired'; END IF;
  IF EXISTS(SELECT 1 FROM fi019_v103_review.revocations r WHERE r.request_hash=rh AND r.document_hash=dh) THEN RETURN 'document_revoked'; END IF;
  -- Never silently free a monetary reservation after a revocation or changed history.
  IF EXISTS(SELECT 1 FROM fi019_v103_review.reservations r
    JOIN fi019_v103_review.case_decisions oldq USING(request_hash)
    JOIN fi019_v103_review.snapshots olds USING(request_hash)
    WHERE r.contract_key=q.contract_key AND (r.amount>0 OR r.principal>0 OR r.interest>0 OR r.loss_amount>0)
      AND (oldq.review_epoch<>q.review_epoch OR oldq.expires_at<=clock_timestamp() OR EXISTS(SELECT 1 FROM fi019_v103_review.revocations v WHERE v.request_hash=r.request_hash))) THEN RETURN 'reconciliation_required'; END IF;
  SELECT * INTO s FROM fi019_v103_review.snapshots WHERE template_hash=th AND input_hash=ih AND request_hash=rh AND document_hash=dh;
  IF NOT FOUND THEN RETURN 'snapshot_missing'; END IF;
  SELECT * INTO d FROM fi019_v103_review.document_decisions WHERE template_hash=th AND input_hash=ih AND request_hash=rh AND document_hash=dh;
  IF NOT FOUND THEN RETURN 'pending'; END IF;
  IF d.status<>'approved_for_internal_qa' OR d.reviewer=q.reviewer THEN RETURN 'document_rejected'; END IF;
  vector:=fi019_v103_review.money_vector(s.body);
  IF vector IS NULL OR vector IS DISTINCT FROM q.facts->'reviewedMoney' THEN RETURN 'money_vector_mismatch'; END IF;
  principal_amount:=(vector->>'balance')::bigint;
  interest_amount:=(vector->>'interest')::bigint;
  v:=(vector->>'penalty')::bigint;
  loss_amount:=(vector->>'losses')::bigint;
  IF v>0 THEN
    scope := s.body#>>'{penaltyDetails,priceScope}';
    p := (s.body#>>'{penaltyDetails,limit}')::bigint;
    used_before := (s.body#>>'{penaltyDetails,priorUsed}')::bigint;
    IF scope IS NULL OR scope NOT IN ('order','separate') OR p IS NULL OR p<=0 OR used_before IS NULL OR used_before<0
      OR scope IS DISTINCT FROM q.facts->>'ledgerPriceScope'
      OR p::text IS DISTINCT FROM q.facts->>'ledgerPrice'
      OR used_before::text IS DISTINCT FROM q.facts->>'ledgerHistoricalUsed'
      OR (scope='separate' AND q.work_key IS NULL) THEN RETURN 'scope_conflict'; END IF;
    wk := CASE WHEN scope='separate' THEN q.work_key ELSE NULL END;
  END IF;
  IF loss_amount>0 THEN
    IF q.loss_key IS NULL THEN RETURN 'loss_conflict'; END IF;
    lk := q.loss_key;
  END IF;
  INSERT INTO fi019_v103_review.contract_locks(contract_key) VALUES(q.contract_key) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM fi019_v103_review.contract_locks WHERE contract_key=q.contract_key FOR UPDATE;
  -- Same legal period in two documents must be manually reconciled even when cap is not exhausted.
  IF v>0 AND EXISTS(
    SELECT 1 FROM fi019_v103_review.reservations r
    JOIN fi019_v103_review.snapshots previous ON previous.request_hash=r.request_hash
    WHERE r.contract_key=q.contract_key AND r.request_hash<>rh AND r.amount>0
      AND r.price_scope=scope AND r.work_key IS NOT DISTINCT FROM wk
      AND (previous.body#>>'{penaltyDetails,start}') <= (s.body#>>'{penaltyDetails,end}')
      AND (s.body#>>'{penaltyDetails,start}') <= (previous.body#>>'{penaltyDetails,end}')
  ) THEN RETURN 'period_conflict'; END IF;
  IF EXISTS(SELECT 1 FROM fi019_v103_review.reservations r WHERE r.request_hash=rh AND r.document_hash=dh) THEN RETURN 'reserved'; END IF;
  IF v>0 THEN
    IF EXISTS(SELECT 1 FROM fi019_v103_review.reservations r WHERE r.contract_key=q.contract_key AND r.amount>0 AND
      (r.price_scope<>scope OR (r.work_key IS NOT DISTINCT FROM wk AND (r.price<>p OR r.historical_used<>used_before)))) THEN RETURN 'scope_conflict'; END IF;
    SELECT COALESCE(sum(r.amount),0) INTO live_used FROM fi019_v103_review.reservations r WHERE r.contract_key=q.contract_key AND r.price_scope=scope AND r.work_key IS NOT DISTINCT FROM wk;
    IF live_used+used_before+v>p THEN RETURN 'cap_conflict'; END IF;
  END IF;
  IF lk IS NOT NULL AND EXISTS(SELECT 1 FROM fi019_v103_review.reservations r WHERE r.contract_key=q.contract_key AND r.loss_key=lk) THEN RETURN 'loss_conflict'; END IF;
  -- Conservative QA policy: no second monetary document for one verified contract, even if its components differ.
  -- Successive demand/claim, partial payments or distinct legal claims require explicit human reconciliation.
  IF EXISTS(SELECT 1 FROM fi019_v103_review.reservations WHERE contract_key=q.contract_key) THEN RETURN 'monetary_reconciliation_required'; END IF;
  INSERT INTO fi019_v103_review.reservations(request_hash,document_hash,contract_key,price_scope,work_key,loss_key,amount,principal,interest,loss_amount,price,historical_used)
    VALUES(rh,dh,q.contract_key,scope,wk,lk,v,principal_amount,interest_amount,loss_amount,p,used_before);
  RETURN 'reserved';
END
$reserve$;
-- Trusted reviewer registers only opaque evidence fingerprints, never raw personal data.
CREATE FUNCTION fi019_v103_review.register_contract(identity text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE k uuid;
BEGIN
 IF identity IS NULL OR identity !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'identity_digest_required' USING ERRCODE='22023'; END IF;
 INSERT INTO fi019_v103_review.contracts(identity_hash) VALUES(identity) ON CONFLICT(identity_hash) DO NOTHING;
 SELECT contract_key INTO k FROM fi019_v103_review.contracts WHERE identity_hash=identity;
 RETURN k;
END $$;
CREATE FUNCTION fi019_v103_review.register_entity(k uuid,t text,e text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE outkey uuid;
BEGIN
 IF t IS NULL OR t NOT IN ('work','loss') OR e IS NULL OR e !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'entity_digest_required' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM fi019_v103_review.contracts WHERE contract_key=k FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_contract' USING ERRCODE='22023'; END IF;
 INSERT INTO fi019_v103_review.entities(contract_key,kind,evidence_hash) VALUES(k,t,e) ON CONFLICT(contract_key,kind,evidence_hash) DO NOTHING;
 SELECT entity_key INTO outkey FROM fi019_v103_review.entities WHERE contract_key=k AND kind=t AND evidence_hash=e;
 RETURN outkey;
END $$;
CREATE FUNCTION fi019_v103_review.advance_epoch(k uuid, expected bigint, ref text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ep bigint; prior bigint;
BEGIN
 IF ref IS NULL OR length(ref) NOT BETWEEN 1 AND 128 THEN RAISE EXCEPTION 'event_ref_required' USING ERRCODE='22023'; END IF;
 SELECT epoch INTO ep FROM fi019_v103_review.contracts WHERE contract_key=k FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_contract' USING ERRCODE='22023'; END IF;
 SELECT epoch INTO prior FROM fi019_v103_review.fact_events WHERE contract_key=k AND event_ref=ref;
 IF FOUND THEN RETURN prior; END IF;
 IF ep IS DISTINCT FROM expected THEN RAISE EXCEPTION 'epoch_conflict' USING ERRCODE='40001'; END IF;
 UPDATE fi019_v103_review.contracts SET epoch=ep+1 WHERE contract_key=k;
 INSERT INTO fi019_v103_review.fact_events(contract_key,epoch,event_ref,actor) VALUES(k,ep+1,ref,session_user);
 RETURN ep+1;
END $$;
CREATE FUNCTION fi019_v103_review.check_case() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM fi019_v103_review.contracts WHERE contract_key=NEW.contract_key AND epoch=NEW.review_epoch FOR UPDATE;
 IF NOT FOUND OR NEW.expires_at<=clock_timestamp() OR NEW.expires_at>clock_timestamp()+interval '24 hours' OR NEW.facts->>'reviewEpoch' IS DISTINCT FROM NEW.review_epoch::text
 OR NEW.facts->>'canonicalContractKey' IS DISTINCT FROM NEW.contract_key::text
 OR fi019_v103_review.money_vector(NEW.facts->'reviewedMoney') IS NULL
 OR fi019_v103_review.money_vector(NEW.facts->'reviewedMoney') IS DISTINCT FROM NEW.facts->'reviewedMoney'
 OR (NEW.work_key IS NOT NULL AND NOT EXISTS(SELECT 1 FROM fi019_v103_review.entities WHERE entity_key=NEW.work_key AND contract_key=NEW.contract_key AND kind='work'))
 OR (NEW.loss_key IS NOT NULL AND NOT EXISTS(SELECT 1 FROM fi019_v103_review.entities WHERE entity_key=NEW.loss_key AND contract_key=NEW.contract_key AND kind='loss'))
 THEN RAISE EXCEPTION 'invalid_or_stale_qualification' USING ERRCODE='22023'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER case_guard BEFORE INSERT ON fi019_v103_review.case_decisions FOR EACH ROW EXECUTE FUNCTION fi019_v103_review.check_case();
CREATE FUNCTION fi019_v103_review.check_final() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE q fi019_v103_review.case_decisions%ROWTYPE;
BEGIN
 SELECT * INTO q FROM fi019_v103_review.case_decisions WHERE request_hash=NEW.request_hash AND status='qualified';
 IF NOT FOUND THEN RAISE EXCEPTION 'qualification_missing' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM fi019_v103_review.contracts WHERE contract_key=q.contract_key AND epoch=q.review_epoch FOR UPDATE;
 IF NOT FOUND OR q.expires_at<=clock_timestamp() OR q.reviewer=NEW.reviewer THEN RAISE EXCEPTION 'final_qualification_invalid' USING ERRCODE='22023'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER final_guard BEFORE INSERT ON fi019_v103_review.document_decisions FOR EACH ROW EXECUTE FUNCTION fi019_v103_review.check_final();
CREATE FUNCTION fi019_v103_review.revoke_document(rh text,dh text,ref text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE k uuid;
BEGIN
 IF ref IS NULL OR length(ref) NOT BETWEEN 1 AND 128 THEN RAISE EXCEPTION 'event_ref_required' USING ERRCODE='22023'; END IF;
 SELECT q.contract_key INTO k FROM fi019_v103_review.case_decisions q JOIN fi019_v103_review.document_decisions d USING(request_hash) WHERE q.request_hash=rh AND d.document_hash=dh AND d.status='approved_for_internal_qa';
 IF NOT FOUND THEN RETURN 'document_missing'; END IF;
 PERFORM 1 FROM fi019_v103_review.contracts WHERE contract_key=k FOR UPDATE;
 INSERT INTO fi019_v103_review.revocations(request_hash,document_hash,event_ref,actor) VALUES(rh,dh,ref,session_user) ON CONFLICT DO NOTHING;
 RETURN 'revoked';
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA fi019_v103_review FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA fi019_v103_review FROM PUBLIC;
GRANT USAGE ON SCHEMA fi019_v103_review TO fi019_v10_app_qa,fi019_v10_facts_qa,fi019_v10_final_qa;
GRANT SELECT ON fi019_v103_review.case_decisions,fi019_v103_review.snapshots TO fi019_v10_app_qa;
GRANT EXECUTE ON FUNCTION fi019_v103_review.stage_snapshot(text,text,text,text,jsonb),fi019_v103_review.reserve(text,text,text,text) TO fi019_v10_app_qa;
GRANT EXECUTE ON FUNCTION fi019_v103_review.register_contract(text),fi019_v103_review.register_entity(uuid,text,text),fi019_v103_review.advance_epoch(uuid,bigint,text) TO fi019_v10_facts_qa;
GRANT INSERT(template_hash,input_hash,request_hash,record_ref,status,facts,contract_key,review_epoch,expires_at,work_key,loss_key) ON fi019_v103_review.case_decisions TO fi019_v10_facts_qa;
GRANT SELECT ON fi019_v103_review.snapshots TO fi019_v10_final_qa;
GRANT INSERT(template_hash,input_hash,request_hash,document_hash,record_ref,status) ON fi019_v103_review.document_decisions TO fi019_v10_final_qa;
GRANT EXECUTE ON FUNCTION fi019_v103_review.revoke_document(text,text,text) TO fi019_v10_final_qa;
