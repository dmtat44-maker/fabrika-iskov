-- Synthetic owner-driven QA only; not real role separation. Run on fresh V10.4 schema.
DO $test$
DECLARE k uuid; k2 uuid; a text:=repeat('a',64); b text:=repeat('b',64); c text:=repeat('c',64); d text:=repeat('d',64); e text:=repeat('e',64); f text:=repeat('f',64);
BEGIN
 k:=fi019_v104_review.register_contract(a,10000000);
 IF k IS DISTINCT FROM fi019_v104_review.register_contract(a,10000000) THEN RAISE EXCEPTION 'identity replay'; END IF;
 k2:=fi019_v104_review.register_contract(b,10000000);
 IF fi019_v104_review.bind_alias(k,c,e)<>'bound' THEN RAISE EXCEPTION 'bind'; END IF;
 IF fi019_v104_review.bind_alias(k2,c,e)<>'alias_conflict' THEN RAISE EXCEPTION 'conflict'; END IF;
 INSERT INTO fi019_v104_review.proposals(document_hash,contract_id,phase,returned_total,principal,evidence,actor) VALUES(d,k,'demand',0,10000000,e,'synthetic_facts');
 IF fi019_v104_review.reconcile(d)<>'internal_qa_recorded' THEN RAISE EXCEPTION 'demand'; END IF;
 IF fi019_v104_review.reconcile(d)<>'already_recorded' THEN RAISE EXCEPTION 'replay'; END IF;
 INSERT INTO fi019_v104_review.proposals(document_hash,contract_id,predecessor,phase,returned_total,principal,evidence,actor) VALUES(f,k,d,'claim',3000000,10000000,e,'synthetic_facts');
 IF fi019_v104_review.reconcile(f)<>'money_conflict' THEN RAISE EXCEPTION 'overclaim'; END IF;
 INSERT INTO fi019_v104_review.proposals(document_hash,contract_id,predecessor,phase,returned_total,principal,evidence,actor) VALUES(repeat('1',64),k,d,'claim',3000000,7000000,e,'synthetic_facts');
 IF fi019_v104_review.reconcile(repeat('1',64))<>'internal_qa_recorded' THEN RAISE EXCEPTION 'claim'; END IF;
 IF fi019_v104_review.reconcile(f)<>'stale_predecessor' THEN RAISE EXCEPTION 'stale'; END IF;
 IF (SELECT count(*) FROM fi019_v104_review.chain WHERE contract_id=k)<>2 THEN RAISE EXCEPTION 'chain count'; END IF;
END $test$;