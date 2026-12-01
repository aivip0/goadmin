BEGIN;
DO $$
DECLARE v integer;
BEGIN
 SELECT schema_version INTO v FROM app_metadata WHERE component='core' FOR UPDATE;
 IF NOT FOUND OR v IS DISTINCT FROM 13 THEN RAISE EXCEPTION 'admin MFA requires core schema version 13'; END IF;
END $$;

-- TOTP secrets are encrypted by the application using SETTINGS_ENCRYPTION_KEY.
-- The database stores only ciphertext; pending setup is separate until verified.
CREATE TABLE admin_user_mfa (
 user_id uuid PRIMARY KEY REFERENCES admin_users(id) ON DELETE CASCADE,
 secret_ciphertext bytea NOT NULL CHECK (octet_length(secret_ciphertext) >= 28),
 enabled_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 last_accepted_step bigint NOT NULL DEFAULT 0 CHECK (last_accepted_step >= 0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE admin_user_mfa_setup (
 user_id uuid PRIMARY KEY REFERENCES admin_users(id) ON DELETE CASCADE,
 secret_ciphertext bytea NOT NULL CHECK (octet_length(secret_ciphertext) >= 28),
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK (expires_at > created_at)
);
CREATE TABLE admin_mfa_challenges (
 token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash)=32),
 user_id uuid NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
 user_auth_version bigint NOT NULL CHECK (user_auth_version > 0),
 purpose varchar(16) NOT NULL CHECK (purpose IN ('setup','verify')),
 attempts smallint NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 5),
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK (expires_at > created_at)
);
CREATE INDEX admin_mfa_challenges_expiry_idx ON admin_mfa_challenges(expires_at);

-- These allowlisted values are consumed by the application, not interpreted as SQL or paths.
INSERT INTO system_settings(key,value_json,is_sensitive)
VALUES ('security.mfa_enabled','false'::jsonb,false),('admin.path','"/admin"'::jsonb,false)
ON CONFLICT(key) DO NOTHING;

DO $$
DECLARE n integer;
BEGIN
 UPDATE app_metadata SET schema_version=14,updated_at=CURRENT_TIMESTAMP WHERE component='core' AND schema_version=13;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>1 THEN RAISE EXCEPTION 'admin MFA version update failed'; END IF;
END $$;
COMMIT;
