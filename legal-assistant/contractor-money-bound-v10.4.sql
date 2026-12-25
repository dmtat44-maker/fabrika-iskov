-- Additional V10.4 money gate: the final reviewer cannot accrue excess penalty against an approved cap.
CREATE OR REPLACE FUNCTION fi019_v104_review.record_accrual(k uuid,d text,t text,p daterange,a bigint,e text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE cap numeric; used_before numeric; gross numeric; b jsonb; bound daterange;
BEGIN
 PERFORM 1 FROM fi019_v104_review.contracts WHERE id=k FOR UPDATE;
 IF NOT FOUND THEN RETURN 'unknown_contract'; END IF;
 IF d IS NULL OR d!~'^[0-9a-f]{64}$' OR e IS NULL OR e!~'^[0-9a-f]{64}$' OR t IS NULL OR t NOT IN ('interest','penalty','losses') OR p IS NULL OR isempty(p) OR lower_inf(p) OR upper_inf(p) OR a IS NULL OR a NOT BETWEEN 1 AND 9007199254740991 THEN RETURN 'invalid_accrual'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.accruals WHERE id=d AND contract_id=k AND kind=t AND period=p AND amount=a AND evidence=e) THEN RETURN 'already_recorded'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.accruals WHERE id=d OR evidence=e) THEN RETURN 'identity_conflict'; END IF;
 IF t='losses' AND EXISTS(SELECT 1 FROM fi019_v104_review.accruals WHERE contract_id=k AND kind='losses') THEN RETURN 'loss_conflict'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.accruals WHERE contract_id=k AND period && p) THEN RETURN 'overlap_manual'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.accruals x WHERE x.contract_id=k AND x.kind<>t AND x.amount>COALESCE((SELECT sum(s.amount) FROM fi019_v104_review.settlements s WHERE s.accrual_id=x.id),0)) THEN RETURN 'incompatible_money'; END IF;
 SELECT s.body INTO b FROM fi019_v104_review.chain c JOIN fi019_v104_review.money_links m USING(document_hash)
 JOIN fi019_v103_review.snapshots s ON s.document_hash=c.document_hash
 WHERE c.contract_id=k AND c.seq=(SELECT max(x.seq) FROM fi019_v104_review.chain x WHERE x.contract_id=k);
 IF NOT FOUND OR COALESCE((b->>t)::numeric,0)<=0 THEN RETURN 'accrual_basis_required'; END IF;
 IF t='penalty' THEN
  cap:=(b#>>'{penaltyDetails,limit}')::numeric;used_before:=(b#>>'{penaltyDetails,priorUsed}')::numeric;
  SELECT COALESCE(sum(x.amount),0) INTO gross FROM fi019_v104_review.accruals x WHERE x.contract_id=k AND x.kind='penalty';
  IF cap IS NULL OR used_before IS NULL OR used_before<0 OR gross+used_before+a>cap THEN RETURN 'cap_conflict'; END IF;
 END IF;
 IF t IN ('interest','penalty') THEN
  bound:=daterange((b#>>ARRAY[t||'Details','start'])::date,(b#>>ARRAY[t||'Details','end'])::date,'[]');
  IF lower_inf(bound) OR upper_inf(bound) OR NOT p <@ bound THEN RETURN 'period_conflict'; END IF;
 END IF;
 SELECT COALESCE(sum(x.amount),0) INTO gross FROM fi019_v104_review.accruals x WHERE x.contract_id=k AND x.kind=t;
 IF gross+a>(b->>t)::numeric THEN RETURN 'accrual_amount_conflict'; END IF;
 INSERT INTO fi019_v104_review.accruals VALUES(d,k,t,p,a,e);
 RETURN 'internal_qa_recorded';
END $$;
