-- QA only. Provision three NEW distinct minimally privileged login roles outside this file.
-- The operator running this DDL must be a separate owner. No role grants to API/public or production.
-- psql must receive :reader_role, :facts_role, :document_role; schema must not exist.
\set ON_ERROR_STOP on
BEGIN;
-- Fail if credentials alias one another or the schema owner.
SELECT 1 / CASE WHEN
  :'reader_role' <> :'facts_role' AND :'reader_role' <> :'document_role'
  AND :'facts_role' <> :'document_role'
  AND current_user NOT IN (:'reader_role',:'facts_role',:'document_role')
  THEN 1 ELSE 0 END AS distinct_roles;
CREATE SCHEMA fi019_v09_review;
REVOKE ALL ON SCHEMA fi019_v09_review FROM PUBLIC;
CREATE DOMAIN fi019_v09_review.digest AS varchar(64) CHECK (VALUE ~ '^[0-9a-f]{64}$');
CREATE TABLE fi019_v09_review.case_decisions (
  template_hash fi019_v09_review.digest NOT NULL,
  input_hash fi019_v09_review.digest NOT NULL,
  request_hash fi019_v09_review.digest NOT NULL,
  reviewer name NOT NULL DEFAULT current_user,
  record_ref text NOT NULL CHECK (length(record_ref) BETWEEN 1 AND 128),
  status text NOT NULL CHECK (status IN ('qualified','rejected')),
  facts jsonb NOT NULL CHECK (jsonb_typeof(facts)='object'),
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (template_hash,input_hash,request_hash)
);
CREATE TABLE fi019_v09_review.document_decisions (
  template_hash fi019_v09_review.digest NOT NULL,
  input_hash fi019_v09_review.digest NOT NULL,
  request_hash fi019_v09_review.digest NOT NULL,
  document_hash fi019_v09_review.digest NOT NULL,
  reviewer name NOT NULL DEFAULT current_user,
  record_ref text NOT NULL CHECK (length(record_ref) BETWEEN 1 AND 128),
  status text NOT NULL CHECK (status IN ('approved_for_internal_qa','rejected')),
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (template_hash,input_hash,request_hash,document_hash),
  FOREIGN KEY (template_hash,input_hash,request_hash)
    REFERENCES fi019_v09_review.case_decisions (template_hash,input_hash,request_hash)
);
REVOKE ALL ON ALL TABLES IN SCHEMA fi019_v09_review FROM PUBLIC;
GRANT USAGE ON SCHEMA fi019_v09_review TO :"reader_role", :"facts_role", :"document_role";
GRANT SELECT ON ALL TABLES IN SCHEMA fi019_v09_review TO :"reader_role";
GRANT INSERT (template_hash,input_hash,request_hash,record_ref,status,facts)
  ON fi019_v09_review.case_decisions TO :"facts_role";
GRANT INSERT (template_hash,input_hash,request_hash,document_hash,record_ref,status)
  ON fi019_v09_review.document_decisions TO :"document_role";
COMMIT;
