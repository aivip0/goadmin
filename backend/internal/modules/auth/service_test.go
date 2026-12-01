package auth

import (
	"bytes"
	"context"
	"errors"
	"testing"
	"time"
)

func TestPasswordAndTokens(t *testing.T) {
	hash, err := HashPassword("a dedicated unit test password")
	if err != nil {
		t.Fatal(err)
	}
	other, err := HashPassword("a dedicated unit test password")
	if err != nil {
		t.Fatal(err)
	}
	if hash == other || !VerifyPassword(hash, "a dedicated unit test password") || VerifyPassword(hash, "wrong") {
		t.Fatal("salt or password verification failed")
	}
	for _, bad := range []string{"", "$argon2id$v=19$m=999999999,t=3,p=1$a$b", passwordPrefix + "a$b"} {
		if VerifyPassword(bad, "wrong") {
			t.Fatal("malformed hash accepted")
		}
	}
	seen := map[string]bool{}
	for range 100 {
		token, hash, err := NewToken()
		if err != nil || !validToken(token) || len(hash) != 32 || seen[token] || string(hash) == token {
			t.Fatal("unsafe session generation")
		}
		seen[token] = true
	}
}

type memoryRepo struct {
	Repository
	a         account
	absent    bool
	failures  int
	limited   bool
	stored    []byte
	revoked   bool
	expired   bool
	reset     bool
	createErr error
}

func (r *memoryRepo) Find(context.Context, string) (account, error) {
	if r.absent {
		return account{}, ErrCredentials
	}
	return r.a, nil
}
func (r *memoryRepo) Attempt(context.Context, []byte, []byte, LoginOutcome) error {
	if r.limited {
		return &Limited{Retry: time.Second}
	}
	return nil
}
func (r *memoryRepo) MFAEnabled(context.Context) (bool, error)            { return false, nil }
func (r *memoryRepo) Failure(context.Context, []byte, LoginOutcome) error { r.failures++; return nil }
func (r *memoryRepo) Create(_ context.Context, a account, hash, key []byte, ttl time.Duration, _ LoginOutcome) (User, error) {
	if r.createErr != nil {
		return User{}, r.createErr
	}
	r.stored = append([]byte(nil), hash...)
	r.failures = 0
	r.reset = true
	return a.User, nil
}
func (r *memoryRepo) Authenticate(_ context.Context, hash []byte, _ time.Duration) (session, error) {
	if r.revoked || r.expired || r.a.Status != "active" || string(hash) != string(r.stored) {
		return session{}, ErrUnauthorized
	}
	return session{User: r.a.User}, nil
}
func (r *memoryRepo) Revoke(context.Context, []byte) error { r.revoked = true; return nil }
func (r *memoryRepo) RevokeAll(context.Context, []byte, time.Duration) error {
	r.revoked = true
	return nil
}

func TestServiceAuthenticationLifecycle(t *testing.T) {
	hash, _ := HashPassword("a dedicated unit test password")
	r := &memoryRepo{a: account{User: User{ID: "test-user", Username: "admin"}, PasswordHash: hash, Status: "active", AuthVersion: 1}}
	s, err := NewService(r, time.Hour, 30*time.Minute)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	for _, mode := range []string{"wrong", "absent", "disabled"} {
		r.absent = mode == "absent"
		r.a.Status = "active"
		password := "a dedicated unit test password"
		if mode == "wrong" {
			password = "wrong"
		}
		if mode == "disabled" {
			r.a.Status = "disabled"
		}
		if _, raw, err := s.Login(ctx, "admin", password, "127.0.0.1"); !errors.Is(err, ErrCredentials) || raw != "" {
			t.Fatal("credential failure disclosed or accepted", mode)
		}
	}
	if r.failures != 3 {
		t.Fatal("failures not recorded")
	}
	r.absent = false
	r.a.Status = "active"
	r.limited = true
	var limited *Limited
	if _, _, err := s.Login(ctx, "admin", "a dedicated unit test password", "127.0.0.1"); !errors.As(err, &limited) {
		t.Fatal("rate limit bypass")
	}
	r.limited = false
	_, raw, err := s.Login(ctx, "admin", "a dedicated unit test password", "127.0.0.1")
	if err != nil || !r.reset || r.failures != 0 || string(r.stored) == raw || string(r.stored) != string(tokenHash(raw)) {
		t.Fatal("unsafe session persistence", err)
	}
	if _, err = s.Me(ctx, raw); err != nil {
		t.Fatal(err)
	}
	for _, mode := range []string{"expired", "revoked", "disabled"} {
		r.expired = mode == "expired"
		r.revoked = mode == "revoked"
		r.a.Status = "active"
		if mode == "disabled" {
			r.a.Status = "disabled"
		}
		if _, err = s.Me(ctx, raw); !errors.Is(err, ErrUnauthorized) {
			t.Fatal("invalid session accepted", mode)
		}
	}
	r.expired = false
	r.revoked = false
	r.a.Status = "active"
	if err = s.Logout(ctx, raw); err != nil {
		t.Fatal(err)
	}
	if _, err = s.Me(ctx, raw); !errors.Is(err, ErrUnauthorized) {
		t.Fatal("logout token reusable")
	}
	if err = s.Logout(ctx, ""); err != nil {
		t.Fatal("logout not idempotent")
	}
	r.createErr = errors.New("transaction failed")
	if _, raw, err = s.Login(ctx, "admin", "a dedicated unit test password", "127.0.0.1"); err == nil || raw != "" {
		t.Fatal("failed transaction leaked token")
	}
}

type memoryMFARepository struct {
	*memoryRepo
	enabled          bool
	hasMFA           bool
	challengeHash    []byte
	challengePurpose string
	setupCipher      []byte
	mfaCipher        []byte
	failedChallenges int
	completedPurpose string
	completedSession []byte
	replay           bool
}

func (r *memoryMFARepository) MFAEnabled(context.Context) (bool, error) { return r.enabled, nil }
func (r *memoryMFARepository) HasMFA(context.Context, string) (bool, error) {
	return r.hasMFA, nil
}
func (r *memoryMFARepository) CreateChallenge(_ context.Context, _ account, digest []byte, purpose string) error {
	r.challengeHash = append([]byte(nil), digest...)
	r.challengePurpose = purpose
	return nil
}
func (r *memoryMFARepository) Challenge(_ context.Context, digest []byte) (mfaChallenge, error) {
	if !bytes.Equal(digest, r.challengeHash) {
		return mfaChallenge{}, ErrUnauthorized
	}
	return mfaChallenge{User: r.a, Purpose: r.challengePurpose}, nil
}
func (r *memoryMFARepository) FailChallenge(context.Context, []byte, LoginOutcome) error {
	r.failedChallenges++
	return nil
}
func (r *memoryMFARepository) SaveSetup(_ context.Context, _ string, ciphertext []byte) error {
	r.setupCipher = append([]byte(nil), ciphertext...)
	return nil
}
func (r *memoryMFARepository) SetupSecret(context.Context, string) ([]byte, error) {
	return append([]byte(nil), r.setupCipher...), nil
}
func (r *memoryMFARepository) MFASecret(context.Context, string) ([]byte, error) {
	return append([]byte(nil), r.mfaCipher...), nil
}
func (r *memoryMFARepository) CompleteMFASetup(_ context.Context, a account, challengeHash, sessionHash, _ []byte, ciphertext []byte, _ int64, _ time.Duration, _ LoginOutcome) (User, error) {
	if !bytes.Equal(challengeHash, r.challengeHash) || r.challengePurpose != "setup" {
		return User{}, ErrUnauthorized
	}
	if !bytes.Equal(r.setupCipher, ciphertext) {
		return User{}, ErrUnauthorized
	}
	r.completedPurpose = "setup"
	r.completedSession = append([]byte(nil), sessionHash...)
	r.mfaCipher = append([]byte(nil), ciphertext...)
	r.hasMFA = true
	return a.User, nil
}
func (r *memoryMFARepository) CompleteMFA(_ context.Context, a account, challengeHash, sessionHash, _ []byte, _ []byte, _ int64, _ time.Duration, _ LoginOutcome) (User, error) {
	if !bytes.Equal(challengeHash, r.challengeHash) || r.challengePurpose != "verify" {
		return User{}, ErrUnauthorized
	}
	if r.replay {
		return User{}, ErrMFACodeReplay
	}
	r.completedPurpose = "verify"
	r.completedSession = append([]byte(nil), sessionHash...)
	return a.User, nil
}

func TestMFAEnrollmentAndLoginChallenge(t *testing.T) {
	hash, err := HashPassword("a dedicated MFA integration password")
	if err != nil {
		t.Fatal(err)
	}
	key := bytes.Repeat([]byte{31}, 32)
	r := &memoryMFARepository{
		memoryRepo: &memoryRepo{a: account{User: User{ID: "mfa-user", Username: "mfa_admin"}, PasswordHash: hash, Status: "active", AuthVersion: 1}},
		enabled:    true,
	}
	s, err := NewService(r, time.Hour, 30*time.Minute, key)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	_, token, err := s.Login(ctx, "mfa_admin", "a dedicated MFA integration password", "127.0.0.1")
	var required *MFARequired
	if token != "" || !errors.As(err, &required) || !required.SetupRequired || !validToken(required.ChallengeToken) || r.challengePurpose != "setup" {
		t.Fatal("MFA setup challenge not required", err)
	}
	setup, err := s.MFASetup(ctx, required.ChallengeToken, "GoAdmin Kit Test")
	if err != nil || !validTOTPSecret(setup.Secret) || !bytes.Contains([]byte(setup.URI), []byte("otpauth://totp/")) {
		t.Fatal("MFA setup secret failed", err)
	}
	code, ok := totpCode(setup.Secret, time.Now().UTC())
	if !ok {
		t.Fatal("test TOTP generation failed")
	}
	user, raw, err := s.ConfirmMFASetup(ctx, required.ChallengeToken, code, "127.0.0.1", "test")
	if err != nil || user.ID != "mfa-user" || !validToken(raw) || r.completedPurpose != "setup" || !bytes.Equal(r.completedSession, tokenHash(raw)) {
		t.Fatal("MFA enrollment completion failed", err)
	}
	if bytes.Contains(r.mfaCipher, []byte(setup.Secret)) || bytes.Contains(r.setupCipher, []byte(setup.Secret)) {
		t.Fatal("TOTP secret stored in plaintext")
	}

	_, challengeToken, err := s.Login(ctx, "mfa_admin", "a dedicated MFA integration password", "127.0.0.1")
	required = nil
	if challengeToken != "" || !errors.As(err, &required) || required.SetupRequired || r.challengePurpose != "verify" {
		t.Fatal("MFA verification challenge not required", err)
	}
	currentCode, _ := totpCode(setup.Secret, time.Now().UTC())
	invalidCode := "000000"
	if invalidCode == currentCode {
		invalidCode = "000001"
	}
	if _, _, err = s.VerifyMFA(ctx, required.ChallengeToken, invalidCode, "127.0.0.1", "test"); !errors.Is(err, ErrMFACode) || r.failedChallenges != 1 {
		t.Fatal("invalid MFA code not bounded", err)
	}
	code, _ = totpCode(setup.Secret, time.Now().UTC())
	r.replay = true
	if _, _, err = s.VerifyMFA(ctx, required.ChallengeToken, code, "127.0.0.1", "test"); !errors.Is(err, ErrMFACodeReplay) {
		t.Fatal("replayed MFA code not identified", err)
	}
	r.replay = false
	user, raw, err = s.VerifyMFA(ctx, required.ChallengeToken, code, "127.0.0.1", "test")
	if err != nil || user.ID != "mfa-user" || !validToken(raw) || r.completedPurpose != "verify" || !bytes.Equal(r.completedSession, tokenHash(raw)) {
		t.Fatal("MFA verification failed", err)
	}
}

func TestTOTPAndSecretEncryption(t *testing.T) {
	const rfcSecret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
	if code, ok := totpCode(rfcSecret, time.Unix(59, 0)); !ok || code != "287082" {
		t.Fatalf("RFC 6238 vector = %q %v", code, ok)
	}
	if step, ok := acceptedTOTPStep(rfcSecret, "287082", time.Unix(59, 0)); !ok || step != 1 {
		t.Fatalf("RFC 6238 step = %d %v", step, ok)
	}
	if verifyTOTP(rfcSecret, "12345", time.Unix(59, 0)) || verifyTOTP(rfcSecret, "abcdef", time.Unix(59, 0)) {
		t.Fatal("malformed TOTP accepted")
	}
	key := bytes.Repeat([]byte{17}, 32)
	ciphertext, err := sealMFAValue(key, []byte("sensitive TOTP seed"))
	if err != nil || bytes.Contains(ciphertext, []byte("sensitive TOTP seed")) {
		t.Fatal("MFA secret sealing failed", err)
	}
	plaintext, err := openMFAValue(key, ciphertext)
	if err != nil || string(plaintext) != "sensitive TOTP seed" {
		t.Fatal("MFA secret opening failed", err)
	}
	if _, err = openMFAValue(bytes.Repeat([]byte{18}, 32), ciphertext); !errors.Is(err, ErrMFAUnavailable) {
		t.Fatal("wrong MFA encryption key accepted", err)
	}
	if _, err = NewService(&memoryRepo{}, time.Hour, time.Minute, []byte("short-key")); !errors.Is(err, ErrMFAUnavailable) {
		t.Fatal("invalid MFA encryption key accepted", err)
	}
}

func validTOTPSecret(secret string) bool {
	_, ok := totpCode(secret, time.Unix(0, 0))
	return ok
}
