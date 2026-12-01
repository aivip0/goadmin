package auth

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/joho/godotenv"
	_ "github.com/lib/pq"
	"goadminkit/backend/internal/core/config"
	"goadminkit/backend/internal/core/database"
	"goadminkit/backend/migrations"
)

func isolatedAuthDatabase(t *testing.T) (*sql.DB, string) {
	t.Helper()
	if os.Getenv("RUN_DB_TESTS") != "1" {
		t.Skip("requires isolated PostgreSQL integration")
	}
	if err := godotenv.Load("../../../../.env"); err != nil && !os.IsNotExist(err) {
		t.Fatal(err)
	}
	cfg, err := config.Load()
	if err != nil {
		t.Fatal(err)
	}
	base, err := database.Open(context.Background(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	var entropy [8]byte
	if _, err = rand.Read(entropy[:]); err != nil {
		t.Fatal(err)
	}
	schema := "phase14_mfa_test_" + hex.EncodeToString(entropy[:])
	ctx := context.Background()
	if _, err = base.SQL.ExecContext(ctx, `CREATE SCHEMA "`+schema+`"`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, e := base.SQL.ExecContext(context.Background(), `DROP SCHEMA "`+schema+`" CASCADE`); e != nil {
			t.Error(e)
		}
		base.SQL.Close()
	})
	databaseURL, err := url.Parse(cfg.DatabaseURL())
	if err != nil {
		t.Fatal(err)
	}
	query := databaseURL.Query()
	query.Set("search_path", schema)
	databaseURL.RawQuery = query.Encode()
	if err = migrations.Up(databaseURL.String()); err != nil {
		t.Fatal(err)
	}
	pool, err := sql.Open("postgres", databaseURL.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { pool.Close() })
	return pool, databaseURL.String()
}

func TestPostgreSQLMFAEnrollmentVerificationAndReplayProtection(t *testing.T) {
	db, _ := isolatedAuthDatabase(t)
	ctx := context.Background()
	key := bytes.Repeat([]byte{73}, 32)
	service, err := NewService(NewRepository(db), time.Hour, 30*time.Minute, key)
	if err != nil {
		t.Fatal(err)
	}
	input := InitialAdmin{Username: "mfa_admin", Email: "mfa@example.test", Password: "dedicated isolated MFA password", DisplayName: "MFA administrator"}
	if _, err = service.Initialize(ctx, input); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, `UPDATE system_settings SET value_json='true'::jsonb,updated_at=clock_timestamp() WHERE key='security.mfa_enabled'`); err != nil {
		t.Fatal(err)
	}

	_, raw, err := service.Login(ctx, input.Username, input.Password, "127.0.0.1")
	var required *MFARequired
	if raw != "" || !errors.As(err, &required) || !required.SetupRequired {
		t.Fatal("MFA enrollment challenge missing", err)
	}
	challenge := required.ChallengeToken
	setup, err := service.MFASetup(ctx, challenge, "GoAdmin Kit Test")
	if err != nil {
		t.Fatal(err)
	}
	var ciphertext []byte
	if err = db.QueryRowContext(ctx, `SELECT secret_ciphertext FROM admin_user_mfa_setup`).Scan(&ciphertext); err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(ciphertext, []byte(setup.Secret)) {
		t.Fatal("pending TOTP secret stored in plaintext")
	}
	var storedChallenges int
	if err = db.QueryRowContext(ctx, `SELECT count(*) FROM admin_mfa_challenges WHERE encode(token_hash,'hex')=$1`, hex.EncodeToString(tokenHash(challenge))).Scan(&storedChallenges); err != nil || storedChallenges != 0 {
		t.Fatal("raw MFA challenge token persisted", storedChallenges, err)
	}
	code, ok := totpCode(setup.Secret, time.Now().UTC())
	if !ok {
		t.Fatal("TOTP generation failed")
	}
	user, session, err := service.ConfirmMFASetup(ctx, challenge, code, "127.0.0.1", "test")
	if err != nil || user.Username != input.Username || !validToken(session) {
		t.Fatal("MFA enrollment failed", err)
	}
	if _, err = service.Me(ctx, session); err != nil {
		t.Fatal("MFA-created Session invalid", err)
	}
	if err = db.QueryRowContext(ctx, `SELECT secret_ciphertext FROM admin_user_mfa`).Scan(&ciphertext); err != nil || bytes.Contains(ciphertext, []byte(setup.Secret)) {
		t.Fatal("active TOTP secret stored in plaintext", err)
	}

	_, raw, err = service.Login(ctx, input.Username, input.Password, "127.0.0.1")
	required = nil
	if raw != "" || !errors.As(err, &required) || required.SetupRequired {
		t.Fatal("MFA verification challenge missing", err)
	}
	invalid := "000000"
	if invalid == code {
		invalid = "000001"
	}
	if _, _, err = service.VerifyMFA(ctx, required.ChallengeToken, invalid, "127.0.0.1", "test"); !errors.Is(err, ErrMFACode) {
		t.Fatal("invalid TOTP code accepted", err)
	}
	var failures int
	if err = db.QueryRowContext(ctx, `SELECT count(*) FROM login_events WHERE user_id=$1 AND outcome='failure'`, user.ID).Scan(&failures); err != nil || failures != 1 {
		t.Fatal("MFA failure not recorded", failures, err)
	}
	code, _ = totpCode(setup.Secret, time.Now().UTC())
	if _, _, err = service.VerifyMFA(ctx, required.ChallengeToken, code, "127.0.0.1", "test"); err != nil {
		t.Fatal("valid TOTP code rejected", err)
	}

	_, raw, err = service.Login(ctx, input.Username, input.Password, "127.0.0.1")
	required = nil
	if raw != "" || !errors.As(err, &required) {
		t.Fatal("replay challenge missing", err)
	}
	if _, _, err = service.VerifyMFA(ctx, required.ChallengeToken, code, "127.0.0.1", "test"); !errors.Is(err, ErrMFACodeReplay) {
		t.Fatal("replayed TOTP step not identified", err)
	}

	_, raw, err = service.Login(ctx, input.Username, input.Password, "127.0.0.1")
	required = nil
	if raw != "" || !errors.As(err, &required) {
		t.Fatal("stale-version challenge missing", err)
	}
	if _, err = db.ExecContext(ctx, `UPDATE admin_users SET auth_version=auth_version+1,updated_at=clock_timestamp() WHERE username=$1`, input.Username); err != nil {
		t.Fatal(err)
	}
	code, _ = totpCode(setup.Secret, time.Now().UTC())
	if _, _, err = service.VerifyMFA(ctx, required.ChallengeToken, code, "127.0.0.1", "test"); !errors.Is(err, ErrUnauthorized) {
		t.Fatal("challenge survived auth_version change", err)
	}
}
