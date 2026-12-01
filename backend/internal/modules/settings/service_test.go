package settings

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

type memoryRepository struct {
	data      map[string]record
	adminPath string
}

func (m *memoryRepository) List(_ context.Context) ([]record, error) {
	list := []record{}
	for _, v := range m.data {
		list = append(list, v)
	}
	return list, nil
}
func (m *memoryRepository) Save(_ context.Context, _ string, entries map[string]record) error {
	for k, v := range entries {
		m.data[k] = v
	}
	return nil
}
func (m *memoryRepository) AdminPath(context.Context) (string, error) {
	if m.adminPath != "" {
		return m.adminPath, nil
	}
	return "/admin", nil
}
func TestRegistryAndSecretEncryption(t *testing.T) {
	ctx := context.Background()
	repo := &memoryRepository{data: map[string]record{}}
	s := NewService(repo, nil)
	if err := s.Update(ctx, "actor", map[string]json.RawMessage{"arbitrary.secret": json.RawMessage(`"no"`)}); !errors.Is(err, ErrInvalid) {
		t.Fatal(err)
	}
	for _, tc := range []struct{ key, raw string }{
		{"site.name", `" "`}, {"site.name", `null`}, {"site.name", `22`},
		{"localization.timezone", `"../etc/passwd"`}, {"localization.timezone", `"Invalid/Zone"`},
		{"localization.language", `"fr"`}, {"branding.logo_path", `"https://evil.test/image.png"`},
		{"branding.logo_path", `"//evil.test/image.png"`}, {"general.default_page_size", `500`},
	} {
		if err := s.Update(ctx, "actor", map[string]json.RawMessage{tc.key: json.RawMessage(tc.raw)}); !errors.Is(err, ErrInvalid) {
			t.Errorf("%s=%s accepted: %v", tc.key, tc.raw, err)
		}
	}
	if err := s.Update(ctx, "actor", map[string]json.RawMessage{"site.name": json.RawMessage(`"Starter"`), "localization.timezone": json.RawMessage(`"Asia/Shanghai"`)}); err != nil {
		t.Fatal(err)
	}
	got, err := s.Get(ctx)
	if err != nil || got.Settings["site.name"].Value != "Starter" || got.Settings["localization.language"].Value != "en" {
		t.Fatalf("got %+v %v", got, err)
	}
	registry["test.secret"] = definition{defaultValue: "", validate: text(128, true), sensitive: true}
	defer delete(registry, "test.secret")
	if err := s.Update(ctx, "actor", map[string]json.RawMessage{"test.secret": json.RawMessage(`"top secret"`)}); !errors.Is(err, ErrKeyUnavailable) {
		t.Fatal(err)
	}
	key := bytes.Repeat([]byte{47}, 32)
	s = NewService(repo, key)
	if err := s.Update(ctx, "actor", map[string]json.RawMessage{"test.secret": json.RawMessage(`"top secret"`)}); err != nil {
		t.Fatal(err)
	}
	stored := repo.data["test.secret"]
	if !stored.sensitive || stored.public != nil || stored.version != 1 || bytes.Contains(stored.encrypted, []byte("top secret")) {
		t.Fatal("secret stored in plaintext")
	}
	got, err = s.Get(ctx)
	if err != nil || got.Settings["test.secret"].Value != nil || !got.Settings["test.secret"].Configured {
		t.Fatalf("secret leaked: %+v %v", got, err)
	}
	if _, err = NewService(repo, nil).Get(ctx); !errors.Is(err, ErrKeyUnavailable) {
		t.Fatal("missing key did not fail closed", err)
	}
}

func TestAdminPathAndMFAConfiguration(t *testing.T) {
	ctx := context.Background()
	repo := &memoryRepository{data: map[string]record{}, adminPath: "/control-panel/console"}
	service := NewService(repo, nil)
	defaults, err := service.Get(ctx)
	if err != nil || defaults.Settings["admin.path"].Value != "/admin" || defaults.Settings["security.mfa_enabled"].Value != false {
		t.Fatalf("security defaults = %+v, %v", defaults.Settings, err)
	}
	if defaults.Capabilities.MFAReady {
		t.Fatal("MFA reported ready without an encryption key")
	}
	if path, err := service.AdminPath(ctx); err != nil || path != "/control-panel/console" {
		t.Fatalf("validated public admin path = %q, %v", path, err)
	}
	repo.adminPath = "/Admin"
	if path, err := service.AdminPath(ctx); err != nil || path != "/admin" {
		t.Fatalf("invalid public admin path did not fail closed: %q, %v", path, err)
	}
	repo.adminPath = "/control-panel"
	gin.SetMode(gin.TestMode)
	router := gin.New()
	RegisterRoutes(router, service, nil, nil)
	request := httptest.NewRequest(http.MethodGet, "/api/v1/public/config", nil)
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusOK || response.Header().Get("Cache-Control") != "no-store" || !bytes.Contains(response.Body.Bytes(), []byte(`"admin_path":"/control-panel"`)) {
		t.Fatalf("public config response = %d %q %s", response.Code, response.Header().Get("Cache-Control"), response.Body.String())
	}
	repo.adminPath = ""
	for _, value := range []string{`"/"`, `"/Admin"`, `"/admin/"`, `"/admin//panel"`, `"/api/private"`, `"/login"`, `"/../private"`, `"/admin?next=1"`} {
		if err = service.Update(ctx, "actor", map[string]json.RawMessage{"admin.path": json.RawMessage(value)}); !errors.Is(err, ErrInvalid) {
			t.Errorf("unsafe admin path %s accepted: %v", value, err)
		}
	}
	if err = service.Update(ctx, "actor", map[string]json.RawMessage{"admin.path": json.RawMessage(`"/control-panel/console"`)}); err != nil {
		t.Fatal(err)
	}
	got, err := service.Get(ctx)
	if err != nil || got.Settings["admin.path"].Value != "/control-panel/console" {
		t.Fatal("admin path was not saved", got, err)
	}
	change := map[string]json.RawMessage{"security.mfa_enabled": json.RawMessage(`true`)}
	if err = service.Update(ctx, "actor", change); !errors.Is(err, ErrKeyUnavailable) {
		t.Fatal("MFA enabled without encryption key", err)
	}
	service = NewService(repo, bytes.Repeat([]byte{91}, 32))
	if err = service.Update(ctx, "actor", change); err != nil {
		t.Fatal("MFA enable with encryption key failed", err)
	}
	got, err = service.Get(ctx)
	if err != nil || got.Settings["security.mfa_enabled"].Value != true || !got.Capabilities.MFAReady {
		t.Fatal("MFA setting was not saved", got, err)
	}
}
