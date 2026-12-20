-- Replace the three placeholders with separate, reviewed QA role identifiers before running.
GRANT USAGE ON SCHEMA fi019_v10_review TO APP_ROLE, FACTS_ROLE, FINAL_ROLE;
GRANT SELECT ON fi019_v10_review.case_decisions,fi019_v10_review.snapshots TO APP_ROLE;
GRANT EXECUTE ON FUNCTION fi019_v10_review.stage_snapshot(text,text,text,text,jsonb),fi019_v10_review.reserve(text,text,text,text) TO APP_ROLE;
GRANT INSERT(template_hash,input_hash,request_hash,record_ref,status,facts,contract_key,work_key,loss_key) ON fi019_v10_review.case_decisions TO FACTS_ROLE;
GRANT SELECT ON fi019_v10_review.snapshots TO FINAL_ROLE;
GRANT INSERT(template_hash,input_hash,request_hash,document_hash,record_ref,status) ON fi019_v10_review.document_decisions TO FINAL_ROLE;
