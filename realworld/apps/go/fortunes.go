package main

import (
	"fmt"
	"html"
	"net/http"
	"sort"
	"strings"
)

func (a *app) fortunes(w http.ResponseWriter, r *http.Request) {
	rows, err := a.pool.Query(a.ctx, "SELECT id, message FROM fortunes")
	if err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	defer rows.Close()
	type fortune struct {
		id  int64
		msg string
	}
	items := []fortune{{0, "Additional fortune added at request time."}}
	for rows.Next() {
		var f fortune
		if err := rows.Scan(&f.id, &f.msg); err != nil {
			writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
			return
		}
		items = append(items, f)
	}
	if err := rows.Err(); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	sort.Slice(items, func(i, j int) bool { return items[i].msg < items[j].msg })
	var b strings.Builder
	b.WriteString("<!DOCTYPE html><html><head><title>Fortunes</title></head><body><table><tr><th>id</th><th>message</th></tr>")
	for _, f := range items {
		fmt.Fprintf(&b, "<tr><td>%d</td><td>%s</td></tr>", f.id, html.EscapeString(f.msg))
	}
	b.WriteString("</table></body></html>")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	writeRaw(w, http.StatusOK, b.String())
}
