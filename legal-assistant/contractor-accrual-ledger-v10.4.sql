CREATE TABLE fi019_v104_review.accruals (
 id text PRIMARY KEY CHECK(id ~ '^[0-9a-f]{64}$'),
 contract_id uuid NOT NULL REFERENCES fi019_v104_review.contracts,
 kind text NOT NULL CHECK(kind IN ('interest','penalty','losses')),
 period daterange NOT NULL CHECK(NOT isempty(period) AND NOT lower_inf(period) AND NOT upper_inf(period)),
 amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 9007199254740991),
 evidence text NOT NULL UNIQUE CHECK(evidence ~ '^[0-9a-f]{64}$')
);
CREATE TABLE fi019_v104_review.settlements (
 id text PRIMARY KEY CHECK(id ~ '^[0-9a-f]{64}$'),
 accrual_id text NOT NULL REFERENCES fi019_v104_review.accruals,
 amount bigint NOT NULL CHECK(amount>0),
 evidence text NOT NULL UNIQUE CHECK(evidence ~ '^[0-9a-f]{64}$')
);
CREATE FUNCTION fi019_v104_review.record_accrual(k uuid,d text,t text,p daterange,a bigint,e text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM fi019_v104_review.contracts WHERE id=k FOR UPDATE;
 IF NOT FOUND THEN RETURN 'unknown_contract'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.accruals WHERE id=d AND contract_id=k AND kind=t AND period=p AND amount=a AND evidence=e) THEN RETURN 'already_recorded'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.accruals WHERE id=d OR evidence=e) THEN RETURN 'identity_conflict'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.accruals WHERE contract_id=k AND period && p) THEN RETURN 'overlap_manual'; END IF;
 INSERT INTO fi019_v104_review.accruals VALUES(d,k,t,p,a,e);
 RETURN 'internal_qa_recorded';
END $$;
CREATE FUNCTION fi019_v104_review.record_settlement(d text,s text,a bigint,e text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE k uuid; cap bigint; paid numeric;
BEGIN
 SELECT contract_id,amount INTO k,cap FROM fi019_v104_review.accruals WHERE id=d;
 IF NOT FOUND THEN RETURN 'unknown_accrual'; END IF;
 PERFORM 1 FROM fi019_v104_review.contracts WHERE id=k FOR UPDATE;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.settlements WHERE id=s AND accrual_id=d AND amount=a AND evidence=e) THEN RETURN 'already_recorded'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.settlements WHERE id=s OR evidence=e) THEN RETURN 'identity_conflict'; END IF;
 SELECT COALESCE(sum(amount),0) INTO paid FROM fi019_v104_review.settlements WHERE accrual_id=d;
 IF a IS NULL OR a<=0 OR paid+a>cap THEN RETURN 'settlement_conflict'; END IF;
 INSERT INTO fi019_v104_review.settlements VALUES(s,d,a,e);
 RETURN 'internal_qa_recorded';
END $$;
REVOKE ALL ON fi019_v104_review.accruals,fi019_v104_review.settlements FROM PUBLIC;
REVOKE ALL ON FUNCTION fi019_v104_review.record_accrual(uuid,text,text,daterange,bigint,text),fi019_v104_review.record_settlement(text,text,bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fi019_v104_review.record_accrual(uuid,text,text,daterange,bigint,text),fi019_v104_review.record_settlement(text,text,bigint,text) TO fi019_v10_final_qa;