-- FI-019 V10.4 final technical QA. Additive, apply only to existing QA branch in one transaction.
ALTER TABLE fi019_v104_review.chain DROP CONSTRAINT chain_principal_check, ADD CONSTRAINT chain_principal_check CHECK(principal BETWEEN 0 AND 9007199254740991);
ALTER TABLE fi019_v104_review.proposals DROP CONSTRAINT proposals_principal_check, ADD CONSTRAINT proposals_principal_check CHECK(principal BETWEEN 0 AND 9007199254740991);
CREATE TABLE fi019_v104_review.accepted_documents (
 document_hash text PRIMARY KEY REFERENCES fi019_v104_review.chain(document_hash),
 contract_id uuid NOT NULL REFERENCES fi019_v104_review.contracts,
 seq bigint NOT NULL,
 request_hash text NOT NULL UNIQUE CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(contract_id,seq)
);
REVOKE ALL ON fi019_v104_review.accepted_documents FROM PUBLIC;
CREATE FUNCTION fi019_v104_review.resolve_contract(f text) RETURNS TABLE(contract_id uuid,anchor text,advance bigint)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT c.id,c.anchor,c.advance FROM fi019_v104_review.aliases a JOIN fi019_v104_review.contracts c ON c.id=a.contract_id WHERE a.fingerprint=f
$$;
REVOKE ALL ON FUNCTION fi019_v104_review.resolve_contract(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fi019_v104_review.resolve_contract(text) TO fi019_v10_facts_qa;
-- Lock V103 first, then V104, consistently with reserve and revoke. No approval or currency by hash alone.
CREATE FUNCTION fi019_v104_review.approved_snapshot(d text,k uuid,phase text,returned bigint,principal bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE old_key uuid; a text; b jsonb; amount bigint;
BEGIN
 IF (SELECT count(*) FROM fi019_v103_review.snapshots WHERE document_hash=d)<>1 THEN RETURN NULL; END IF;
 SELECT q.contract_key INTO old_key FROM fi019_v103_review.snapshots s JOIN fi019_v103_review.case_decisions q USING(template_hash,input_hash,request_hash) WHERE s.document_hash=d;
 SELECT x.identity_hash INTO a FROM fi019_v103_review.contracts x WHERE x.contract_key=old_key FOR UPDATE;
 SELECT c.advance INTO amount FROM fi019_v104_review.contracts c WHERE c.id=k AND c.anchor=a FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT s.body INTO b FROM fi019_v103_review.snapshots s JOIN fi019_v103_review.case_decisions q USING(template_hash,input_hash,request_hash)
 JOIN fi019_v103_review.contracts x USING(contract_key) JOIN fi019_v103_review.document_decisions f USING(template_hash,input_hash,request_hash,document_hash)
 WHERE s.document_hash=d AND q.contract_key=old_key AND q.status='qualified' AND q.expires_at>clock_timestamp() AND q.review_epoch=x.epoch
 AND f.status='approved_for_internal_qa' AND f.reviewer<>q.reviewer
 AND NOT EXISTS(SELECT 1 FROM fi019_v103_review.revocations v WHERE v.request_hash=q.request_hash OR v.document_hash=d)
 AND fi019_v103_review.money_vector(s.body) IS NOT NULL AND fi019_v103_review.money_vector(s.body)=q.facts->'reviewedMoney';
 IF NOT FOUND OR b->>'status' IS DISTINCT FROM 'draft' OR b->>'documentHash' IS DISTINCT FROM d OR b->>'phase' IS DISTINCT FROM (CASE phase WHEN 'demand' THEN 'before_delivery' WHEN 'claim' THEN 'after_delivery' ELSE NULL END)
 OR b->>'advance' IS DISTINCT FROM amount::text OR b->>'returned' IS DISTINCT FROM returned::text OR b->>'balance' IS DISTINCT FROM principal::text
 OR b->'release' IS DISTINCT FROM 'false'::jsonb OR b->'sale' IS DISTINCT FROM 'false'::jsonb THEN RETURN NULL; END IF;
 RETURN b;
END $$;
REVOKE ALL ON FUNCTION fi019_v104_review.approved_snapshot(text,uuid,text,bigint,bigint) FROM PUBLIC;
CREATE OR REPLACE FUNCTION fi019_v104_review.reconcile(d text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE p fi019_v104_review.proposals%ROWTYPE; prior fi019_v104_review.chain%ROWTYPE; a bigint; b jsonb;
BEGIN
 SELECT * INTO p FROM fi019_v104_review.proposals WHERE document_hash=d;
 IF NOT FOUND THEN RETURN 'missing'; END IF;
 IF p.actor=session_user THEN RETURN 'self_review'; END IF;
 IF p.expires_at<=clock_timestamp() THEN RETURN 'expired'; END IF;
 b:=fi019_v104_review.approved_snapshot(d,p.contract_id,p.phase,p.returned_total,p.principal);
 IF b IS NULL THEN RETURN 'snapshot_mismatch'; END IF;
 SELECT advance INTO a FROM fi019_v104_review.contracts WHERE id=p.contract_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.chain WHERE document_hash=d) THEN RETURN 'already_recorded'; END IF;
 SELECT * INTO prior FROM fi019_v104_review.chain WHERE contract_id=p.contract_id ORDER BY seq DESC LIMIT 1;
 IF p.predecessor IS DISTINCT FROM prior.document_hash THEN RETURN 'stale_predecessor'; END IF;
 IF prior.seq IS NULL AND p.phase<>'demand' OR prior.seq IS NOT NULL AND (prior.phase<>'demand' OR p.phase<>'claim') THEN RETURN 'phase_conflict'; END IF;
 IF prior.seq IS NOT NULL AND NOT EXISTS(SELECT 1 FROM fi019_v104_review.accepted_documents WHERE document_hash=prior.document_hash AND contract_id=p.contract_id) THEN RETURN 'prior_reservation_missing'; END IF;
 IF p.returned_total<COALESCE(prior.returned_total,0) OR p.returned_total>a OR p.principal<>a-p.returned_total THEN RETURN 'money_conflict'; END IF;
 INSERT INTO fi019_v104_review.chain VALUES(p.contract_id,COALESCE(prior.seq,0)+1,d,p.predecessor,p.phase,p.returned_total,p.principal,p.evidence,p.actor,session_user);
 RETURN 'internal_qa_recorded';
END $$;
CREATE OR REPLACE FUNCTION fi019_v104_review.link_snapshot(d text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c fi019_v104_review.chain%ROWTYPE; b jsonb;
BEGIN
 SELECT * INTO c FROM fi019_v104_review.chain WHERE document_hash=d;
 IF NOT FOUND THEN RETURN 'chain_missing'; END IF;
 b:=fi019_v104_review.approved_snapshot(d,c.contract_id,c.phase,c.returned_total,c.principal);
 IF b IS NULL THEN RETURN 'snapshot_mismatch'; END IF;
 IF c.seq<>(SELECT max(x.seq) FROM fi019_v104_review.chain x WHERE x.contract_id=c.contract_id) THEN RETURN 'stale_predecessor'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.money_links WHERE document_hash=d) THEN RETURN 'already_linked'; END IF;
 INSERT INTO fi019_v104_review.money_links VALUES(d,d,COALESCE((b->>'interest')::bigint,0),COALESCE((b->>'penalty')::bigint,0),COALESCE((b->>'losses')::bigint,0));
 RETURN 'internal_qa_linked';
END $$;
CREATE OR REPLACE FUNCTION fi019_v104_review.checked_money(d text) RETURNS TABLE(principal bigint,interest bigint,penalty bigint,losses bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c fi019_v104_review.chain%ROWTYPE; b jsonb; gross numeric;
BEGIN
 SELECT * INTO c FROM fi019_v104_review.chain WHERE document_hash=d;
 IF NOT FOUND THEN RETURN; END IF;
 b:=fi019_v104_review.approved_snapshot(d,c.contract_id,c.phase,c.returned_total,c.principal);
 IF b IS NULL THEN RETURN; END IF;
 IF c.seq<>(SELECT max(x.seq) FROM fi019_v104_review.chain x WHERE x.contract_id=c.contract_id) THEN RETURN; END IF;
 IF COALESCE((b->>'penalty')::bigint,0)>0 THEN
  SELECT COALESCE(sum(a.amount),0) INTO gross FROM fi019_v104_review.accruals a WHERE a.contract_id=c.contract_id AND a.kind='penalty';
  IF b#>>'{penaltyDetails,limit}' IS NULL OR b#>>'{penaltyDetails,priorUsed}' IS NULL OR gross+(b#>>'{penaltyDetails,priorUsed}')::numeric>(b#>>'{penaltyDetails,limit}')::numeric THEN RETURN; END IF;
 END IF;
 RETURN QUERY WITH balances AS (
 SELECT a.kind,sum(a.amount-COALESCE((SELECT sum(s.amount) FROM fi019_v104_review.settlements s WHERE s.accrual_id=a.id),0)) AS remaining
 FROM fi019_v104_review.accruals a WHERE a.contract_id=c.contract_id GROUP BY a.kind
 ) SELECT c.principal,m.interest,m.penalty,m.losses FROM fi019_v104_review.money_links m WHERE m.document_hash=d
 AND m.source_hash=d AND m.interest=COALESCE((b->>'interest')::bigint,0) AND m.penalty=COALESCE((b->>'penalty')::bigint,0) AND m.losses=COALESCE((b->>'losses')::bigint,0)
 AND m.interest=COALESCE((SELECT remaining FROM balances WHERE kind='interest'),0)
 AND m.penalty=COALESCE((SELECT remaining FROM balances WHERE kind='penalty'),0)
 AND m.losses=COALESCE((SELECT remaining FROM balances WHERE kind='losses'),0);
END $$;
CREATE OR REPLACE FUNCTION fi019_v104_review.record_accrual(k uuid,d text,t text,p daterange,a bigint,e text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM fi019_v104_review.contracts WHERE id=k FOR UPDATE;
 IF NOT FOUND THEN RETURN 'unknown_contract'; END IF;
 IF d IS NULL OR d!~'^[0-9a-f]{64}$' OR e IS NULL OR e!~'^[0-9a-f]{64}$' OR t IS NULL OR t NOT IN ('interest','penalty','losses') OR p IS NULL OR isempty(p) OR lower_inf(p) OR upper_inf(p) OR a IS NULL OR a NOT BETWEEN 1 AND 9007199254740991 THEN RETURN 'invalid_accrual'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.accruals WHERE id=d AND contract_id=k AND kind=t AND period=p AND amount=a AND evidence=e) THEN RETURN 'already_recorded'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.accruals WHERE id=d OR evidence=e) THEN RETURN 'identity_conflict'; END IF;
 IF t='losses' AND EXISTS(SELECT 1 FROM fi019_v104_review.accruals WHERE contract_id=k AND kind='losses') THEN RETURN 'loss_conflict'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.accruals WHERE contract_id=k AND period && p) THEN RETURN 'overlap_manual'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.accruals x WHERE x.contract_id=k AND x.kind<>t AND x.amount>COALESCE((SELECT sum(s.amount) FROM fi019_v104_review.settlements s WHERE s.accrual_id=x.id),0)) THEN RETURN 'incompatible_money'; END IF;
 INSERT INTO fi019_v104_review.accruals VALUES(d,k,t,p,a,e);
 RETURN 'internal_qa_recorded';
END $$;
CREATE OR REPLACE FUNCTION fi019_v104_review.reserve_checked(t text,i text,r text,d text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result text; c fi019_v104_review.chain%ROWTYPE; prior fi019_v104_review.accepted_documents%ROWTYPE;
BEGIN
 BEGIN
 result:=fi019_v103_review.reserve(t,i,r,d);
 IF result NOT IN ('reserved','monetary_reconciliation_required') THEN RETURN result; END IF;
 IF NOT EXISTS(SELECT 1 FROM fi019_v104_review.checked_money(d)) THEN RAISE EXCEPTION USING ERRCODE='P1040', MESSAGE='v104_money_review_required'; END IF;
 SELECT * INTO c FROM fi019_v104_review.chain WHERE document_hash=d;
 IF result='monetary_reconciliation_required' THEN
  SELECT * INTO prior FROM fi019_v104_review.accepted_documents WHERE document_hash=c.predecessor AND contract_id=c.contract_id AND seq=c.seq-1;
  IF NOT FOUND OR c.seq<>2 OR c.phase<>'claim' OR NOT EXISTS(SELECT 1 FROM fi019_v103_review.reservations z WHERE z.request_hash=prior.request_hash AND z.document_hash=prior.document_hash) THEN RETURN result; END IF;
 END IF;
 INSERT INTO fi019_v104_review.accepted_documents(document_hash,contract_id,seq,request_hash) VALUES(d,c.contract_id,c.seq,r) ON CONFLICT(document_hash) DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM fi019_v104_review.accepted_documents x WHERE x.document_hash=d AND x.contract_id=c.contract_id AND x.seq=c.seq AND x.request_hash=r) THEN RAISE EXCEPTION USING ERRCODE='P1040', MESSAGE='v104_money_review_required'; END IF;
 RETURN 'reserved';
 EXCEPTION WHEN SQLSTATE 'P1040' THEN RETURN 'v104_money_review_required'; END;
END $$;
REVOKE EXECUTE ON FUNCTION fi019_v103_review.reserve(text,text,text,text) FROM fi019_v10_app_qa;
