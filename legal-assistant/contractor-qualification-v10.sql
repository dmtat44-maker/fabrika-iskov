-- QA only. Provision three separate roles out of band. Do not grant the service owner/app membership in reviewer roles.
CREATE SCHEMA fi019_v10_review;
REVOKE ALL ON SCHEMA fi019_v10_review FROM PUBLIC;
CREATE DOMAIN fi019_v10_review.digest AS varchar(64) CHECK (VALUE ~ '^[0-9a-f]{64}$');
CREATE TABLE fi019_v10_review.case_decisions (
  template_hash fi019_v10_review.digest NOT NULL,
  input_hash fi019_v10_review.digest NOT NULL,
  request_hash fi019_v10_review.digest PRIMARY KEY,
  reviewer name NOT NULL DEFAULT current_user,
  record_ref text NOT NULL CHECK (length(record_ref) BETWEEN 1 AND 128),
  status text NOT NULL CHECK (status IN ('qualified','rejected')),
  facts jsonb NOT NULL CHECK (jsonb_typeof(facts)='object'),
  contract_key uuid NOT NULL,
  work_key uuid,
  loss_key uuid,
  UNIQUE(template_hash,input_hash,request_hash)
);
CREATE TABLE fi019_v10_review.snapshots (
  template_hash fi019_v10_review.digest NOT NULL,
  input_hash fi019_v10_review.digest NOT NULL,
  request_hash fi019_v10_review.digest PRIMARY KEY,
  document_hash fi019_v10_review.digest NOT NULL,
  body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(template_hash,input_hash,request_hash,document_hash),
  FOREIGN KEY(template_hash,input_hash,request_hash) REFERENCES fi019_v10_review.case_decisions(template_hash,input_hash,request_hash)
);
CREATE TABLE fi019_v10_review.document_decisions (
  template_hash fi019_v10_review.digest NOT NULL,
  input_hash fi019_v10_review.digest NOT NULL,
  request_hash fi019_v10_review.digest NOT NULL,
  document_hash fi019_v10_review.digest NOT NULL,
  reviewer name NOT NULL DEFAULT current_user,
  record_ref text NOT NULL CHECK (length(record_ref) BETWEEN 1 AND 128),
  status text NOT NULL CHECK (status IN ('approved_for_internal_qa','rejected')),
  PRIMARY KEY(request_hash,document_hash),
  FOREIGN KEY(template_hash,input_hash,request_hash,document_hash) REFERENCES fi019_v10_review.snapshots(template_hash,input_hash,request_hash,document_hash)
);
CREATE TABLE fi019_v10_review.contract_locks(contract_key uuid PRIMARY KEY);
CREATE TABLE fi019_v10_review.reservations (
  request_hash fi019_v10_review.digest PRIMARY KEY REFERENCES fi019_v10_review.snapshots(request_hash),
  document_hash fi019_v10_review.digest NOT NULL,
  contract_key uuid NOT NULL REFERENCES fi019_v10_review.contract_locks(contract_key),
  price_scope text CHECK (price_scope IN ('order','separate')),
  work_key uuid,
  loss_key uuid,
  amount bigint NOT NULL CHECK (amount>=0),
  price bigint,
  historical_used bigint,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(contract_key,loss_key)
);
CREATE INDEX ON fi019_v10_review.reservations(contract_key,work_key);
CREATE FUNCTION fi019_v10_review.stage_snapshot(th text, ih text, rh text, dh text, draft jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $stage$
DECLARE
  q fi019_v10_review.case_decisions%ROWTYPE;
  saved jsonb;
BEGIN
  SELECT * INTO q FROM fi019_v10_review.case_decisions WHERE template_hash=th AND input_hash=ih AND request_hash=rh AND status='qualified';
  IF NOT FOUND OR jsonb_typeof(draft) IS DISTINCT FROM 'object' OR octet_length(draft::text)>262144
    OR draft->>'status' IS DISTINCT FROM 'draft' OR draft->>'requestHash' IS DISTINCT FROM rh OR draft->>'templateHash' IS DISTINCT FROM th
    OR draft->>'documentHash' IS DISTINCT FROM dh OR draft->>'qualificationRef' IS DISTINCT FROM q.record_ref
    OR draft->'release' IS DISTINCT FROM 'false'::jsonb OR draft->'sale' IS DISTINCT FROM 'false'::jsonb THEN
    RETURN NULL;
  END IF;
  INSERT INTO fi019_v10_review.snapshots(template_hash,input_hash,request_hash,document_hash,body)
    VALUES(th,ih,rh,dh,draft) ON CONFLICT(request_hash) DO NOTHING;
  SELECT body INTO saved FROM fi019_v10_review.snapshots WHERE template_hash=th AND input_hash=ih AND request_hash=rh AND document_hash=dh;
  RETURN saved;
END
$stage$;
CREATE FUNCTION fi019_v10_review.reserve(th text, ih text, rh text, dh text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $reserve$
DECLARE
  q fi019_v10_review.case_decisions%ROWTYPE;
  d fi019_v10_review.document_decisions%ROWTYPE;
  s fi019_v10_review.snapshots%ROWTYPE;
  p bigint; v bigint; used_before bigint; live_used numeric; loss_amount bigint; scope text; wk uuid; lk uuid;
BEGIN
  SELECT * INTO q FROM fi019_v10_review.case_decisions WHERE template_hash=th AND input_hash=ih AND request_hash=rh AND status='qualified';
  IF NOT FOUND THEN RETURN 'qualification_changed'; END IF;
  SELECT * INTO s FROM fi019_v10_review.snapshots WHERE template_hash=th AND input_hash=ih AND request_hash=rh AND document_hash=dh;
  IF NOT FOUND THEN RETURN 'snapshot_missing'; END IF;
  SELECT * INTO d FROM fi019_v10_review.document_decisions WHERE template_hash=th AND input_hash=ih AND request_hash=rh AND document_hash=dh;
  IF NOT FOUND THEN RETURN 'pending'; END IF;
  IF d.status<>'approved_for_internal_qa' OR d.reviewer=q.reviewer THEN RETURN 'document_rejected'; END IF;
  v := (s.body->>'penalty')::bigint; loss_amount := (s.body->>'losses')::bigint;
  IF v IS NULL OR v<0 OR loss_amount IS NULL OR loss_amount<0 THEN RETURN 'snapshot_invalid'; END IF;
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
  INSERT INTO fi019_v10_review.contract_locks(contract_key) VALUES(q.contract_key) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM fi019_v10_review.contract_locks WHERE contract_key=q.contract_key FOR UPDATE;
  IF EXISTS(SELECT 1 FROM fi019_v10_review.reservations r WHERE r.request_hash=rh AND r.document_hash=dh) THEN RETURN 'reserved'; END IF;
  IF v>0 THEN
    IF EXISTS(SELECT 1 FROM fi019_v10_review.reservations r WHERE r.contract_key=q.contract_key AND r.amount>0 AND
      (r.price_scope<>scope OR (r.work_key IS NOT DISTINCT FROM wk AND (r.price<>p OR r.historical_used<>used_before)))) THEN RETURN 'scope_conflict'; END IF;
    SELECT COALESCE(sum(r.amount),0) INTO live_used FROM fi019_v10_review.reservations r WHERE r.contract_key=q.contract_key AND r.price_scope=scope AND r.work_key IS NOT DISTINCT FROM wk;
    IF live_used+used_before+v>p THEN RETURN 'cap_conflict'; END IF;
  END IF;
  IF lk IS NOT NULL AND EXISTS(SELECT 1 FROM fi019_v10_review.reservations r WHERE r.contract_key=q.contract_key AND r.loss_key=lk) THEN RETURN 'loss_conflict'; END IF;
  INSERT INTO fi019_v10_review.reservations(request_hash,document_hash,contract_key,price_scope,work_key,loss_key,amount,price,historical_used)
    VALUES(rh,dh,q.contract_key,scope,wk,lk,v,p,used_before);
  RETURN 'reserved';
END
$reserve$;
REVOKE ALL ON ALL TABLES IN SCHEMA fi019_v10_review FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA fi019_v10_review FROM PUBLIC;
