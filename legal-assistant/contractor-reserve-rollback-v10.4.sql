CREATE OR REPLACE FUNCTION fi019_v104_review.reserve_checked(t text,i text,r text,d text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result text;
BEGIN
 BEGIN
 result:=fi019_v103_review.reserve(t,i,r,d);
 IF result='reserved' AND NOT EXISTS(SELECT 1 FROM fi019_v104_review.checked_money(d)) THEN
 RAISE EXCEPTION USING ERRCODE='P1040', MESSAGE='v104_money_review_required';
 END IF;
 RETURN result;
 EXCEPTION WHEN SQLSTATE 'P1040' THEN
 RETURN 'v104_money_review_required';
 END;
END $$;