package main

import (
	"net/http"
	"strconv"
	"time"
)

func delayHandler(w http.ResponseWriter, r *http.Request) {
	ms := 10
	if v := r.URL.Query().Get("ms"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			ms = n
		}
	}
	if ms < 0 {
		ms = 0
	}
	if ms > 1000 {
		ms = 1000
	}
	time.Sleep(time.Duration(ms) * time.Millisecond)
	writeJSON(w, http.StatusOK, map[string]int{"ms": ms})
}
