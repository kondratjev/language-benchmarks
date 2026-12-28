package main

import (
	"encoding/csv"
	"net/http"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

func csvRow(i int) []string {
	name := "user-" + strconv.Itoa(i)
	var quote string
	switch {
	case i%997 == 0:
		quote = `he said "hi, there"`
	case i%991 == 0:
		quote = "line1\nline2"
	default:
		quote = "quote-" + strconv.Itoa(i)
	}
	note := "note-" + strconv.Itoa(i)
	if i%991 == 0 {
		note = "multi,part"
	}
	return []string{strconv.Itoa(i), name, quote, note}
}

func (a *app) csvImport(w http.ResponseWriter, r *http.Request) {
	mr, err := r.MultipartReader()
	if err != nil {
		writeRaw(w, http.StatusBadRequest, `{"error":"bad request"}`)
		return
	}
	var rows [][]string
	found := false
	for {
		p, err := mr.NextPart()
		if err != nil {
			break
		}
		if p.FormName() == "file" {
			recs, err := csv.NewReader(p).ReadAll()
			_ = p.Close()
			if err != nil {
				writeRaw(w, http.StatusBadRequest, `{"error":"bad csv"}`)
				return
			}
			rows = recs
			found = true
			break
		}
		_ = p.Close()
	}
	if !found || len(rows) == 0 {
		writeRaw(w, http.StatusBadRequest, `{"error":"bad request"}`)
		return
	}
	hdr := rows[0]
	if len(hdr) != 4 || hdr[0] != "id" || hdr[1] != "name" || hdr[2] != "quote" || hdr[3] != "note" {
		writeRaw(w, http.StatusBadRequest, `{"error":"bad header"}`)
		return
	}
	var checksum int64
	b := &pgx.Batch{}
	for _, rec := range rows[1:] {
		if len(rec) != 4 {
			writeRaw(w, http.StatusBadRequest, `{"error":"bad row"}`)
			return
		}
		id, err := strconv.ParseInt(rec[0], 10, 64)
		if err != nil {
			writeRaw(w, http.StatusBadRequest, `{"error":"bad row"}`)
			return
		}
		checksum += id
		b.Queue("INSERT INTO csv_items(id, name, quote, note) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING",
			id, rec[1], rec[2], rec[3])
	}
	br := a.pool.SendBatch(a.ctx, b)
	defer br.Close()
	for i := 0; i < b.Len(); i++ {
		if _, err := br.Exec(); err != nil {
			writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
			return
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{"rows": len(rows) - 1, "checksum": checksum})
}

func csvField(f string) string {
	if strings.ContainsAny(f, ",\"\r\n") {
		return "\"" + strings.ReplaceAll(f, "\"", "\"\"") + "\""
	}
	return f
}

func csvExport(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	var b strings.Builder
	b.WriteString("id,name,quote,note\r\n")
	for i := 1; i <= 10000; i++ {
		row := csvRow(i)
		for j, f := range row {
			if j > 0 {
				b.WriteByte(',')
			}
			b.WriteString(csvField(f))
		}
		b.WriteString("\r\n")
	}
	_, _ = w.Write([]byte(b.String()))
}
