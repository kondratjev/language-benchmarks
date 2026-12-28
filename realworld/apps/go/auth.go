package main

import (
	"net/http"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const jwtSecret = "realworld-secret-2026-32-bytes-key"

func authToken(w http.ResponseWriter, r *http.Request) {
	tok := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.RegisteredClaims{
		Subject:   "bench",
		ExpiresAt: jwt.NewNumericDate(time.Unix(4102444800, 0)),
		IssuedAt:  jwt.NewNumericDate(time.Now()),
	})
	signed, err := tok.SignedString([]byte(jwtSecret))
	if err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"jwt error"}`)
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Token string `json:"token"`
	}{signed})
}

func authVerify(w http.ResponseWriter, r *http.Request) {
	auth := r.Header.Get("Authorization")
	token, ok := strings.CutPrefix(auth, "Bearer ")
	if !ok {
		writeRaw(w, http.StatusUnauthorized, `{"error":"unauthorized"}`)
		return
	}
	claims := &jwt.RegisteredClaims{}
	parsed, err := jwt.ParseWithClaims(token, claims, func(t *jwt.Token) (any, error) {
		return []byte(jwtSecret), nil
	}, jwt.WithValidMethods([]string{"HS256"}), jwt.WithExpirationRequired())
	if err != nil || !parsed.Valid || claims.Subject == "" {
		writeRaw(w, http.StatusUnauthorized, `{"error":"unauthorized"}`)
		return
	}
	writeJSON(w, http.StatusOK, struct {
		OK  bool   `json:"ok"`
		Sub string `json:"sub"`
	}{true, claims.Subject})
}
