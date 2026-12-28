package main

import (
	"bytes"
	"compress/gzip"
	"net/http"
	"strconv"
	"strings"
)

type captureWriter struct {
	header http.Header
	status int
	body   bytes.Buffer
}

func (c *captureWriter) Header() http.Header { return c.header }

func (c *captureWriter) WriteHeader(status int) { c.status = status }

func (c *captureWriter) Write(p []byte) (int, error) { return c.body.Write(p) }

// gzipIfAccepted compresses the response with gzip (default level)
// only when the client sends Accept-Encoding: gzip; otherwise the
// handler runs unmodified. Scoped to the /large-json route only.
func gzipIfAccepted(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
			next(w, r)
			return
		}
		cw := &captureWriter{header: make(http.Header), status: http.StatusOK}
		next(cw, r)
		var buf bytes.Buffer
		gw := gzip.NewWriter(&buf)
		_, _ = gw.Write(cw.body.Bytes())
		_ = gw.Close()
		for k, vs := range cw.header {
			if strings.EqualFold(k, "Content-Length") {
				continue
			}
			for _, v := range vs {
				w.Header().Add(k, v)
			}
		}
		w.Header().Set("Content-Encoding", "gzip")
		w.Header().Set("Content-Length", strconv.Itoa(buf.Len()))
		w.WriteHeader(cw.status)
		_, _ = w.Write(buf.Bytes())
	}
}
