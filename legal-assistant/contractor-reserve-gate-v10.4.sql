CREATE FUNCTION fi019_v104_review.reserve_checked(t text,i text,r text,d text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result text;
BEGIN
 result:=fi019_v103_review.reserve(t,i,r,d);
 IF result='reserved' AND NOT EXISTS(SELECT 1 FROM fi019_v104_review.checked_money(d)) THEN
 RETURN 'v104_money_review_required';
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION fi019_v104_review.reserve_checked(text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fi019_v104_review.reserve_checked(text,text,text,text) TO fi019_v10_app_qa;
REVOKE EXECUTE ON FUNCTION fi019_v103_review.reserve(text,text,text,text) FROM fi019_v10_app_qa;