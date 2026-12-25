CREATE OR REPLACE FUNCTION fi019_v104_review.link_snapshot(d text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c fi019_v104_review.chain%ROWTYPE; b jsonb; k uuid; anchor_hash text; i bigint; n bigint; l bigint;
BEGIN
 SELECT * INTO c FROM fi019_v104_review.chain WHERE document_hash=d;
 IF NOT FOUND THEN RETURN 'chain_missing'; END IF;
 SELECT q.contract_key INTO k FROM fi019_v103_review.snapshots s JOIN fi019_v103_review.case_decisions q USING(template_hash,input_hash,request_hash) WHERE s.document_hash=d;
 IF NOT FOUND THEN RETURN 'snapshot_missing'; END IF;
 SELECT identity_hash INTO anchor_hash FROM fi019_v103_review.contracts WHERE contract_key=k FOR UPDATE;
 PERFORM 1 FROM fi019_v104_review.contracts WHERE id=c.contract_id AND anchor=anchor_hash FOR UPDATE;
 IF NOT FOUND THEN RETURN 'canonical_mismatch'; END IF;
 SELECT s.body INTO b FROM fi019_v103_review.snapshots s JOIN fi019_v103_review.case_decisions q USING(template_hash,input_hash,request_hash)
 JOIN fi019_v103_review.contracts x USING(contract_key)
 JOIN fi019_v103_review.document_decisions f USING(template_hash,input_hash,request_hash,document_hash)
 WHERE s.document_hash=d AND q.contract_key=k AND q.status='qualified' AND q.expires_at>clock_timestamp() AND q.review_epoch=x.epoch
 AND f.status='approved_for_internal_qa' AND f.reviewer<>q.reviewer
 AND NOT EXISTS(SELECT 1 FROM fi019_v103_review.revocations v WHERE v.request_hash=q.request_hash OR v.document_hash=d);
 IF NOT FOUND OR b->>'status' IS DISTINCT FROM 'draft' OR b->>'documentHash' IS DISTINCT FROM d OR (b->>'balance')::bigint IS DISTINCT FROM c.principal OR (b->>'returned')::bigint IS DISTINCT FROM c.returned_total THEN RETURN 'snapshot_mismatch'; END IF;
 i:=COALESCE((b->>'interest')::bigint,0); n:=COALESCE((b->>'penalty')::bigint,0); l:=COALESCE((b->>'losses')::bigint,0);
 IF i<0 OR n<0 OR l<0 OR (i>0)::int+(n>0)::int+(l>0)::int>1 THEN RETURN 'money_manual'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.money_links WHERE document_hash=d) THEN RETURN 'already_linked'; END IF;
 INSERT INTO fi019_v104_review.money_links VALUES(d,d,i,n,l);
 RETURN 'internal_qa_linked';
END $$;