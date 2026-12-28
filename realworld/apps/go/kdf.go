package main

import (
	"net/http"

	"github.com/alexedwards/argon2id"
	json "github.com/goccy/go-json"
	"golang.org/x/crypto/bcrypt"
)

const (
	argon2Mem  = 16 * 1024
	argon2Time = 2
	argon2Max  = 8
)

var argon2Sem = make(chan struct{}, argon2Max)

var argon2Params = &argon2id.Params{
	Memory:      argon2Mem,
	Iterations:  argon2Time,
	Parallelism: 1,
	SaltLength:  16,
	KeyLength:   32,
}

func password(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Password == "" {
		writeRaw(w, http.StatusBadRequest, `{"error":"bad request"}`)
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), 10)
	if err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"hash error"}`)
		return
	}
	if err := bcrypt.CompareHashAndPassword(hash, []byte(req.Password)); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"verify error"}`)
		return
	}
	writeRaw(w, http.StatusOK, `{"ok":true}`)
}

func argon2Handler(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Password == "" {
		writeRaw(w, http.StatusBadRequest, `{"error":"bad request"}`)
		return
	}
	argon2Sem <- struct{}{}
	defer func() { <-argon2Sem }()
	hash, err := argon2id.CreateHash(req.Password, argon2Params)
	if err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"hash error"}`)
		return
	}
	ok, err := argon2id.ComparePasswordAndHash(req.Password, hash)
	if err != nil || !ok {
		writeRaw(w, http.StatusInternalServerError, `{"error":"verify error"}`)
		return
	}
	writeRaw(w, http.StatusOK, `{"ok":true}`)
}
