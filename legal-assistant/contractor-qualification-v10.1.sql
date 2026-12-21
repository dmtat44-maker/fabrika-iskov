-- V10.1 QA-only, additive migration: reject cross-request overlapping sanctions, even below cap.
CREATE OR REPLACE FUNCTION fi019_v10_review.reserve(th text, ih text, rh text, dh text)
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
  v := CASE WHEN s.body->>'phase'='before_delivery' THEN 0 ELSE (s.body->>'penalty')::bigint END; loss_amount := CASE WHEN s.body->>'phase'='before_delivery' THEN 0 ELSE (s.body->>'losses')::bigint END;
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
  -- Same legal period in two documents must be manually reconciled even when cap is not exhausted.
  IF v>0 AND EXISTS(
    SELECT 1 FROM fi019_v10_review.reservations r
    JOIN fi019_v10_review.snapshots previous ON previous.request_hash=r.request_hash
    WHERE r.contract_key=q.contract_key AND r.request_hash<>rh AND r.amount>0
      AND r.price_scope=scope AND r.work_key IS NOT DISTINCT FROM wk
      AND (previous.body#>>'{penaltyDetails,start}') <= (s.body#>>'{penaltyDetails,end}')
      AND (s.body#>>'{penaltyDetails,start}') <= (previous.body#>>'{penaltyDetails,end}')
  ) THEN RETURN 'period_conflict'; END IF;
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
