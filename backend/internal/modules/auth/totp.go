package auth

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"io"
	"strings"
	"time"
)

// newTOTPSecret creates a 160-bit secret suitable for the RFC 6238 SHA-1 profile
// commonly supported by authenticator applications.
func newTOTPSecret() (string, error) {
	secret := make([]byte, 20)
	if _, err := rand.Read(secret); err != nil {
		return "", err
	}
	return base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(secret), nil
}

func totpCode(secret string, at time.Time) (string, bool) {
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(strings.ToUpper(strings.TrimSpace(secret)))
	if err != nil || len(key) < 16 {
		return "", false
	}
	var counter [8]byte
	binary.BigEndian.PutUint64(counter[:], uint64(at.Unix()/30))
	mac := hmac.New(sha1.New, key)
	_, _ = mac.Write(counter[:])
	sum := mac.Sum(nil)
	offset := sum[len(sum)-1] & 0x0f
	n := (binary.BigEndian.Uint32(sum[offset:offset+4]) & 0x7fffffff) % 1_000_000
	return fmt.Sprintf("%06d", n), true
}

func verifyTOTP(secret, code string, now time.Time) bool {
	if len(code) != 6 {
		return false
	}
	for _, char := range code {
		if char < '0' || char > '9' {
			return false
		}
	}
	for drift := -1; drift <= 1; drift++ {
		want, ok := totpCode(secret, now.Add(time.Duration(drift)*30*time.Second))
		if ok && hmac.Equal([]byte(want), []byte(code)) {
			return true
		}
	}
	return false
}

func acceptedTOTPStep(secret, code string, now time.Time) (int64, bool) {
	if len(code) != 6 {
		return 0, false
	}
	for _, char := range code {
		if char < '0' || char > '9' {
			return 0, false
		}
	}
	current := now.Unix() / 30
	for drift := int64(-1); drift <= 1; drift++ {
		want, ok := totpCode(secret, time.Unix((current+drift)*30, 0))
		if ok && hmac.Equal([]byte(want), []byte(code)) {
			return current + drift, true
		}
	}
	return 0, false
}

func sealMFAValue(key, plaintext []byte) ([]byte, error) {
	if len(key) != 32 {
		return nil, ErrMFAUnavailable
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, ErrMFAUnavailable
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, ErrMFAUnavailable
	}
	nonce := make([]byte, aead.NonceSize())
	if _, err = io.ReadFull(rand.Reader, nonce); err != nil {
		return nil, err
	}
	return aead.Seal(nonce, nonce, plaintext, nil), nil
}

func openMFAValue(key, ciphertext []byte) ([]byte, error) {
	if len(key) != 32 {
		return nil, ErrMFAUnavailable
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, ErrMFAUnavailable
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, ErrMFAUnavailable
	}
	if len(ciphertext) < aead.NonceSize() {
		return nil, ErrMFAUnavailable
	}
	plaintext, err := aead.Open(nil, ciphertext[:aead.NonceSize()], ciphertext[aead.NonceSize():], nil)
	if err != nil {
		return nil, ErrMFAUnavailable
	}
	return plaintext, nil
}

func totpURI(secret, issuer, account string) string {
	label := urlEscape(issuer + ":" + account)
	return "otpauth://totp/" + label + "?secret=" + secret + "&issuer=" + urlEscape(issuer) + "&algorithm=SHA1&digits=6&period=30"
}

func urlEscape(value string) string {
	const hex = "0123456789ABCDEF"
	var out strings.Builder
	for _, b := range []byte(value) {
		if b >= 'a' && b <= 'z' || b >= 'A' && b <= 'Z' || b >= '0' && b <= '9' || strings.ContainsRune("-_.~", rune(b)) {
			out.WriteByte(b)
		} else {
			out.WriteByte('%')
			out.WriteByte(hex[b>>4])
			out.WriteByte(hex[b&15])
		}
	}
	return out.String()
}
