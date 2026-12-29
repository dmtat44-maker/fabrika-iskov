-- DEC-021: apply only to winter-bonus-54939231 / br-frosty-bar-bhvdo1yn.
-- Existing fabrika.orders and related tables cannot represent versions, binary bytes,
-- or atomic cross-order event deduplication. Keep the synthetic MVP state isolated.
CREATE SCHEMA fi019_mvp_client_qa;
REVOKE ALL ON SCHEMA fi019_mvp_client_qa FROM PUBLIC;
CREATE TABLE fi019_mvp_client_qa.state (
 scope text PRIMARY KEY CHECK(scope ~ '^qa-v01-[a-z0-9-]{1,60}$'),
 revision bigint NOT NULL CHECK(revision>=0),
 body jsonb NOT NULL CHECK(jsonb_typeof(body)='object' AND body->>'mode'='qa' AND jsonb_typeof(body->'orders')='object' AND jsonb_typeof(body->'payments')='object' AND jsonb_typeof(body->'updates')='object' AND jsonb_typeof(body->'tickets')='object' AND octet_length(body::text)<=8388608),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON fi019_mvp_client_qa.state FROM PUBLIC;
CREATE FUNCTION fi019_mvp_client_qa.read_state(p_scope text) RETURNS TABLE(revision bigint,body jsonb)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT s.revision,s.body FROM fi019_mvp_client_qa.state s WHERE s.scope=p_scope
$$;
CREATE FUNCTION fi019_mvp_client_qa.write_state(p_scope text,p_expected bigint,p_body jsonb) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_revision bigint;
BEGIN
 IF p_scope IS NULL OR p_scope !~ '^qa-v01-[a-z0-9-]{1,60}$' OR p_expected IS NULL OR p_expected < -1 OR p_body IS NULL OR p_body->>'mode' IS DISTINCT FROM 'qa' OR jsonb_typeof(p_body->'orders') IS DISTINCT FROM 'object' THEN
   RAISE EXCEPTION 'invalid_qa_storage_state' USING ERRCODE='22023';
 END IF;
 IF EXISTS(SELECT 1 FROM jsonb_each(p_body->'orders') AS o(id,value) WHERE value->'release' IS DISTINCT FROM 'false'::jsonb OR value->'sale' IS DISTINCT FROM 'false'::jsonb OR value->>'product' IS DISTINCT FROM 'contractor_advance' OR value->>'version' IS DISTINCT FROM 'V10.4' OR value#>>'{terms,currency}' IS DISTINCT FROM 'TEST') THEN
   RAISE EXCEPTION 'commercial_state_rejected' USING ERRCODE='22023';
 END IF;
 IF p_expected=-1 THEN
   INSERT INTO fi019_mvp_client_qa.state(scope,revision,body) VALUES(p_scope,0,p_body) ON CONFLICT(scope) DO NOTHING RETURNING revision INTO v_revision;
 ELSE
   UPDATE fi019_mvp_client_qa.state SET body=p_body,revision=revision+1,updated_at=clock_timestamp() WHERE scope=p_scope AND revision=p_expected RETURNING revision INTO v_revision;
 END IF;
 RETURN v_revision;
END $$;
REVOKE ALL ON FUNCTION fi019_mvp_client_qa.read_state(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION fi019_mvp_client_qa.write_state(text,bigint,jsonb) FROM PUBLIC;
GRANT USAGE ON SCHEMA fi019_mvp_client_qa TO fi019_v101_app_login;
GRANT EXECUTE ON FUNCTION fi019_mvp_client_qa.read_state(text),fi019_mvp_client_qa.write_state(text,bigint,jsonb) TO fi019_v101_app_login;

