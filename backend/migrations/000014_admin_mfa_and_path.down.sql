BEGIN;
LOCK TABLE admin_mfa_challenges, admin_user_mfa_setup, admin_user_mfa IN ACCESS EXCLUSIVE MODE;
DO $$
DECLARE v integer;
BEGIN
 SELECT schema_version INTO v FROM app_metadata WHERE component='core' FOR UPDATE;
 IF NOT FOUND OR v IS DISTINCT FROM 14 THEN RAISE EXCEPTION 'admin MFA rollback requires core schema version 14'; END IF;
 IF EXISTS (SELECT 1 FROM admin_user_mfa)
    OR EXISTS (SELECT 1 FROM admin_user_mfa_setup)
    OR EXISTS (SELECT 1 FROM admin_mfa_challenges) THEN
   RAISE EXCEPTION 'refusing to remove MFA configuration or challenges';
 END IF;
 IF (SELECT count(*) FROM system_settings WHERE key IN ('security.mfa_enabled','admin.path')) <> 2
    OR EXISTS (SELECT 1 FROM system_settings WHERE key IN ('security.mfa_enabled','admin.path') AND value_json IS DISTINCT FROM CASE key WHEN 'security.mfa_enabled' THEN 'false'::jsonb ELSE '"/admin"'::jsonb END) THEN
   RAISE EXCEPTION 'refusing to remove modified security settings';
 END IF;
END $$;
DROP TABLE admin_mfa_challenges;
DROP TABLE admin_user_mfa_setup;
DROP TABLE admin_user_mfa;
DELETE FROM system_settings WHERE key IN ('security.mfa_enabled','admin.path');
DO $$
DECLARE n integer;
BEGIN
 UPDATE app_metadata SET schema_version=13,updated_at=CURRENT_TIMESTAMP WHERE component='core' AND schema_version=14;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>1 THEN RAISE EXCEPTION 'admin MFA rollback version update failed'; END IF;
END $$;
COMMIT;
