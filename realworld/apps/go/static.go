package main

import (
	"net/http"
	"os"
)

const staticPath = "/tmp/static.bin"

func init() {
	buf := make([]byte, 256*1024)
	for i := range buf {
		buf[i] = byte((i*31 + 7) & 0xFF)
	}
	_ = os.WriteFile(staticPath, buf, 0o644)
}

func staticFile(w http.ResponseWriter, r *http.Request) {
	f, err := os.Open(staticPath)
	if err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"static unavailable"}`)
		return
	}
	defer f.Close()
	fi, err := f.Stat()
	if err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"static unavailable"}`)
		return
	}
	http.ServeContent(w, r, "static.bin", fi.ModTime(), f)
}
