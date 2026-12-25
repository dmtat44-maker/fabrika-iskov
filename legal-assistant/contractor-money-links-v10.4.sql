CREATE TABLE fi019_v104_review.money_links (
 document_hash text PRIMARY KEY REFERENCES fi019_v104_review.chain(document_hash),
 source_hash text NOT NULL UNIQUE CHECK(source_hash ~ '^[0-9a-f]{64}$'),
 interest bigint NOT NULL CHECK(interest>=0), penalty bigint NOT NULL CHECK(penalty>=0), losses bigint NOT NULL CHECK(losses>=0),
 CHECK ((interest>0)::int+(penalty>0)::int+(losses>0)::int<=1)
);
REVOKE ALL ON fi019_v104_review.money_links FROM PUBLIC;
CREATE FUNCTION fi019_v104_review.link_snapshot(d text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c fi019_v104_review.chain%ROWTYPE; b jsonb; p fi019_v104_review.money_links%ROWTYPE; i bigint; n bigint; l bigint; k uuid;
BEGIN
 SELECT * INTO c FROM fi019_v104_review.chain WHERE document_hash=d;
 IF NOT FOUND THEN RETURN 'chain_missing'; END IF;
 PERFORM 1 FROM fi019_v104_review.contracts WHERE id=c.contract_id FOR UPDATE;
 SELECT s.body,q.contract_key INTO b,k FROM fi019_v103_review.snapshots s JOIN fi019_v103_review.case_decisions q USING(template_hash,input_hash,request_hash) WHERE s.document_hash=d AND q.status='qualified' AND q.expires_at>clock_timestamp();
 IF NOT FOUND OR k IS DISTINCT FROM c.contract_id OR b->>'status' IS DISTINCT FROM 'draft' OR b->>'documentHash' IS DISTINCT FROM d OR (b->>'balance')::bigint IS DISTINCT FROM c.principal OR (b->>'returned')::bigint IS DISTINCT FROM c.returned_total THEN RETURN 'snapshot_mismatch'; END IF;
 i:=COALESCE((b->>'interest')::bigint,0); n:=COALESCE((b->>'penalty')::bigint,0); l:=COALESCE((b->>'losses')::bigint,0);
 IF i<0 OR n<0 OR l<0 OR (i>0)::int+(n>0)::int+(l>0)::int>1 THEN RETURN 'money_manual'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.money_links WHERE document_hash=d) THEN RETURN 'already_linked'; END IF;
 IF c.predecessor IS NOT NULL THEN
 SELECT * INTO p FROM fi019_v104_review.money_links WHERE document_hash=c.predecessor;
 IF NOT FOUND THEN RETURN 'prior_money_missing'; END IF;
 IF p.interest<>0 OR p.penalty<>0 OR p.losses<>0 THEN RETURN 'prior_sanctions_manual'; END IF;
 END IF;
 INSERT INTO fi019_v104_review.money_links VALUES(d,d,i,n,l);
 RETURN 'internal_qa_linked';
END $$;
REVOKE ALL ON FUNCTION fi019_v104_review.link_snapshot(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fi019_v104_review.link_snapshot(text) TO fi019_v10_final_qa;
GRANT SELECT ON fi019_v104_review.money_links TO fi019_v10_app_qa;