package main

import (
	"net/http"
	"strconv"
)

func (a *app) rangeScan(w http.ResponseWriter, r *http.Request) {
	start := 1
	if v := r.URL.Query().Get("start"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			start = n
		}
	}
	length := 20
	if v := r.URL.Query().Get("len"); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			length = n
		}
	}
	if start < 1 {
		start = 1
	}
	if length < 1 {
		length = 1
	}
	if length > 100 {
		length = 100
	}
	rows, err := a.pool.Query(a.ctx,
		"SELECT id, code, url FROM links WHERE id >= $1 ORDER BY id LIMIT $2", start, length)
	if err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	defer rows.Close()
	type rangeRow struct {
		ID   int64  `json:"id"`
		Code string `json:"code"`
		URL  string `json:"url"`
	}
	out := make([]rangeRow, 0, length)
	for rows.Next() {
		var row rangeRow
		if err := rows.Scan(&row.ID, &row.Code, &row.URL); err != nil {
			writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
			return
		}
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	writeJSON(w, http.StatusOK, out)
}
