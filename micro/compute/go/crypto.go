package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/ed25519"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"time"
)

const (
	hashBytes    = 64 * 1024 * 1024
	hashPasses   = 4
	edIters      = 10_000
	hmacIters    = 20_000
	hmacMsgBytes = 4096
	aesIters     = 20_000
	aesMsgBytes  = 4096
)

func fnv1a(buf []byte, passes int) uint32 {
	h := uint32(2166136261)
	for p := 0; p < passes; p++ {
		for _, b := range buf {
			h ^= uint32(b)
			h *= 16777619
		}
	}
	return h
}

func ed25519Bench() uint32 {
	var seed [ed25519.SeedSize]byte
	for i := range seed {
		seed[i] = byte(i)
	}
	var msg [64]byte
	for i := range msg {
		msg[i] = byte((i*7 + 3) & 0xff)
	}
	priv := ed25519.NewKeyFromSeed(seed[:])
	pub := priv.Public().(ed25519.PublicKey)
	start := time.Now()
	var sig []byte
	for i := 0; i < edIters; i++ {
		sig = ed25519.Sign(priv, msg[:])
		if !ed25519.Verify(pub, msg[:], sig) {
			panic("ed25519 verify failed")
		}
	}
	checksum := binary.BigEndian.Uint32(sig[0:4])
	report("ed25519", start, checksum)
	return checksum
}

func hmacBench() string {
	key := make([]byte, 32)
	for i := range key {
		key[i] = byte(i*7 + 3)
	}
	msg := make([]byte, hmacMsgBytes)
	for i := range msg {
		msg[i] = byte(i*31 + 7)
	}
	mac := hmac.New(sha256.New, key)
	digest := make([]byte, 0, 32)
	start := time.Now()
	for i := 0; i < hmacIters; i++ {
		mac.Reset()
		mac.Write(msg)
		digest = mac.Sum(digest[:0])
	}
	checksum := hex.EncodeToString(digest)
	report("hmac", start, checksum)
	return checksum
}

func aesBench() string {
	key := make([]byte, 32)
	for i := range key {
		key[i] = byte(i*7 + 3)
	}
	nonce := make([]byte, 12)
	for i := range nonce {
		nonce[i] = byte(i*3 + 11)
	}
	msg := make([]byte, aesMsgBytes)
	for i := range msg {
		msg[i] = byte(i*31 + 7)
	}
	aad := []byte("bench-aad-000001")
	block, err := aes.NewCipher(key)
	if err != nil {
		panic("aes key")
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		panic("aes gcm")
	}
	ct := make([]byte, 0, len(msg)+gcm.Overhead())
	pt := make([]byte, 0, len(msg))
	start := time.Now()
	for i := 0; i < aesIters; i++ {
		binary.BigEndian.PutUint32(nonce[8:], uint32(i))
		ct = gcm.Seal(ct[:0], nonce, msg, aad)
		pt, err = gcm.Open(pt[:0], nonce, ct, aad)
		if err != nil || len(pt) != len(msg) || pt[0] != msg[0] || pt[len(msg)-1] != msg[len(msg)-1] {
			panic("aes failed")
		}
	}
	checksum := hex.EncodeToString(ct[len(ct)-gcm.Overhead():])
	report("aesgcm", start, checksum)
	return checksum
}
