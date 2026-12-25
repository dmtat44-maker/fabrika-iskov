CREATE FUNCTION fi019_v104_review.checked_money(d text) RETURNS TABLE(principal bigint,interest bigint,penalty bigint,losses bigint) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE k uuid;
BEGIN
 SELECT c.contract_id INTO k FROM fi019_v104_review.chain c WHERE c.document_hash=d;
 IF NOT FOUND THEN RETURN; END IF;
 PERFORM 1 FROM fi019_v104_review.contracts WHERE id=k FOR UPDATE;
 RETURN QUERY
 WITH balances AS (
 SELECT a.kind,sum(a.amount-COALESCE((SELECT sum(s.amount) FROM fi019_v104_review.settlements s WHERE s.accrual_id=a.id),0)) AS remaining
 FROM fi019_v104_review.accruals a WHERE a.contract_id=k GROUP BY a.kind
 )
 SELECT c.principal,m.interest,m.penalty,m.losses
 FROM fi019_v104_review.chain c JOIN fi019_v104_review.money_links m USING(document_hash)
 WHERE c.document_hash=d AND c.seq=(SELECT max(x.seq) FROM fi019_v104_review.chain x WHERE x.contract_id=k)
 AND m.interest=COALESCE((SELECT remaining FROM balances WHERE kind='interest'),0)
 AND m.penalty=COALESCE((SELECT remaining FROM balances WHERE kind='penalty'),0)
 AND m.losses=COALESCE((SELECT remaining FROM balances WHERE kind='losses'),0);
END $$;
REVOKE ALL ON FUNCTION fi019_v104_review.checked_money(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fi019_v104_review.checked_money(text) TO fi019_v10_app_qa;