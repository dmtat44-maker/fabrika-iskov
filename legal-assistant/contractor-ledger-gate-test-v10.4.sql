DO $$ DECLARE k uuid; d text; a text; t text; v bigint; h text; BEGIN
FOREACH t IN ARRAY ARRAY['interest','penalty','losses'] LOOP
 h:=encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex');
 k:=fi019_v104_review.register_contract(h,100000);
 d:=encode(sha256(convert_to(h||'doc','UTF8')),'hex'); a:=encode(sha256(convert_to(h||'accrual','UTF8')),'hex');
 INSERT INTO fi019_v104_review.chain(contract_id,seq,document_hash,phase,returned_total,principal,evidence,facts_actor,final_actor) VALUES(k,1,d,'demand',0,100000,h,'synthetic_facts','synthetic_final');
 INSERT INTO fi019_v104_review.money_links VALUES(d,d,CASE WHEN t='interest' THEN 10000 ELSE 0 END,CASE WHEN t='penalty' THEN 10000 ELSE 0 END,CASE WHEN t='losses' THEN 10000 ELSE 0 END);
 IF EXISTS(SELECT 1 FROM fi019_v104_review.checked_money(d)) THEN RAISE EXCEPTION 'missing accrual accepted'; END IF;
 IF fi019_v104_review.record_accrual(k,a,t,'[2026-12-01,2026-12-02)'::daterange,10000,h)<>'internal_qa_recorded' THEN RAISE EXCEPTION 'accrual failed'; END IF;
 SELECT CASE t WHEN 'interest' THEN interest WHEN 'penalty' THEN penalty ELSE losses END INTO v FROM fi019_v104_review.checked_money(d);
 IF v IS DISTINCT FROM 10000 THEN RAISE EXCEPTION 'positive failed %',t; END IF;
 IF fi019_v104_review.record_settlement(a,encode(sha256(convert_to(h||'payment','UTF8')),'hex'),3000,encode(sha256(convert_to(h||'receipt','UTF8')),'hex'))<>'internal_qa_recorded' THEN RAISE EXCEPTION 'settlement failed'; END IF;
 IF EXISTS(SELECT 1 FROM fi019_v104_review.checked_money(d)) THEN RAISE EXCEPTION 'stale accepted %',t; END IF;
END LOOP;
END $$;