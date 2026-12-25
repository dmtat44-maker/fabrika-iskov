-- V10.4 QA-only reconciliation ledger. Principal-only pilot; other components fail closed.
CREATE SCHEMA fi019_v104_review;
REVOKE ALL ON SCHEMA fi019_v104_review FROM PUBLIC;
CREATE TABLE fi019_v104_review.contracts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), anchor text UNIQUE NOT NULL CHECK(anchor ~ '^[0-9a-f]{64}$'), advance bigint NOT NULL CHECK(advance BETWEEN 1 AND 9007199254740991));
CREATE TABLE fi019_v104_review.aliases(fingerprint text PRIMARY KEY CHECK(fingerprint ~ '^[0-9a-f]{64}$'), contract_id uuid NOT NULL REFERENCES fi019_v104_review.contracts, evidence text NOT NULL CHECK(evidence ~ '^[0-9a-f]{64}$'));
CREATE TABLE fi019_v104_review.chain(contract_id uuid NOT NULL REFERENCES fi019_v104_review.contracts, seq bigint NOT NULL, document_hash text UNIQUE NOT NULL CHECK(document_hash ~ '^[0-9a-f]{64}$'), predecessor text, phase text NOT NULL CHECK(phase IN ('demand','claim')), returned_total bigint NOT NULL CHECK(returned_total>=0), principal bigint NOT NULL CHECK(principal>0), evidence text NOT NULL CHECK(evidence ~ '^[0-9a-f]{64}$'), facts_actor name NOT NULL, final_actor name NOT NULL, PRIMARY KEY(contract_id,seq), CHECK(facts_actor<>final_actor));
CREATE TABLE fi019_v104_review.proposals(document_hash text PRIMARY KEY CHECK(document_hash ~ '^[0-9a-f]{64}$'), contract_id uuid NOT NULL REFERENCES fi019_v104_review.contracts, predecessor text, phase text NOT NULL CHECK(phase IN ('demand','claim')), returned_total bigint NOT NULL CHECK(returned_total>=0), principal bigint NOT NULL CHECK(principal>0), evidence text NOT NULL CHECK(evidence ~ '^[0-9a-f]{64}$'), actor name NOT NULL DEFAULT session_user, expires_at timestamptz NOT NULL DEFAULT (clock_timestamp()+interval '24 hours'));
CREATE FUNCTION fi019_v104_review.register_contract(a text, amount bigint) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE k uuid; old_amount bigint;
BEGIN
 INSERT INTO fi019_v104_review.contracts(anchor,advance) VALUES(a,amount) ON CONFLICT(anchor) DO NOTHING;
 SELECT id,advance INTO k,old_amount FROM fi019_v104_review.contracts WHERE anchor=a FOR UPDATE;
 IF old_amount IS DISTINCT FROM amount THEN RAISE EXCEPTION 'anchor_conflict' USING ERRCODE='22023'; END IF;
 INSERT INTO fi019_v104_review.aliases VALUES(a,k,a) ON CONFLICT DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM fi019_v104_review.aliases WHERE fingerprint=a AND contract_id=k) THEN RAISE EXCEPTION 'alias_conflict' USING ERRCODE='22023'; END IF;
 RETURN k;
END $$;
CREATE FUNCTION fi019_v104_review.bind_alias(k uuid,f text,e text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM fi019_v104_review.contracts WHERE id=k FOR UPDATE;
 IF NOT FOUND THEN RETURN 'unknown_contract'; END IF;
 INSERT INTO fi019_v104_review.aliases VALUES(f,k,e) ON CONFLICT DO NOTHING;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.aliases WHERE fingerprint=f AND contract_id=k AND evidence=e) THEN RETURN 'bound'; END IF;
 RETURN 'alias_conflict';
END $$;
CREATE FUNCTION fi019_v104_review.reconcile(d text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE p fi019_v104_review.proposals%ROWTYPE; prior fi019_v104_review.chain%ROWTYPE; a bigint;
BEGIN
 SELECT * INTO p FROM fi019_v104_review.proposals WHERE document_hash=d;
 IF NOT FOUND THEN RETURN 'missing'; END IF;
 SELECT advance INTO a FROM fi019_v104_review.contracts WHERE id=p.contract_id FOR UPDATE;
 IF p.actor=session_user THEN RETURN 'self_review'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.chain WHERE document_hash=d) THEN RETURN 'already_recorded'; END IF;
 IF p.expires_at<=clock_timestamp() THEN RETURN 'expired'; END IF;
 SELECT * INTO prior FROM fi019_v104_review.chain WHERE contract_id=p.contract_id ORDER BY seq DESC LIMIT 1;
 IF p.predecessor IS DISTINCT FROM prior.document_hash THEN RETURN 'stale_predecessor'; END IF;
 IF prior.seq IS NULL AND p.phase<>'demand' OR prior.seq IS NOT NULL AND (prior.phase<>'demand' OR p.phase<>'claim') THEN RETURN 'phase_conflict'; END IF;
 IF p.returned_total<COALESCE(prior.returned_total,0) OR p.returned_total>=a OR p.principal<>a-p.returned_total THEN RETURN 'money_conflict'; END IF;
 INSERT INTO fi019_v104_review.chain VALUES(p.contract_id,COALESCE(prior.seq,0)+1,d,p.predecessor,p.phase,p.returned_total,p.principal,p.evidence,p.actor,session_user);
 RETURN 'internal_qa_recorded';
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA fi019_v104_review FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA fi019_v104_review FROM PUBLIC;
GRANT USAGE ON SCHEMA fi019_v104_review TO fi019_v10_facts_qa,fi019_v10_final_qa,fi019_v10_app_qa;
GRANT EXECUTE ON FUNCTION fi019_v104_review.register_contract(text,bigint),fi019_v104_review.bind_alias(uuid,text,text) TO fi019_v10_facts_qa;
GRANT INSERT(document_hash,contract_id,predecessor,phase,returned_total,principal,evidence) ON fi019_v104_review.proposals TO fi019_v10_facts_qa;
GRANT SELECT ON fi019_v104_review.proposals TO fi019_v10_final_qa;
GRANT EXECUTE ON FUNCTION fi019_v104_review.reconcile(text) TO fi019_v10_final_qa;
GRANT SELECT ON fi019_v104_review.chain,fi019_v104_review.aliases TO fi019_v10_app_qa;
