package main

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"

	json "github.com/goccy/go-json"
	"github.com/jackc/pgx/v5"
)

type linkReq struct {
	URL string `json:"url"`
}

func (a *app) getLink(w http.ResponseWriter, r *http.Request) {
	code := r.PathValue("code")
	var gotCode, url string
	err := a.pool.QueryRow(a.ctx, "SELECT code, url FROM links WHERE code = $1", code).Scan(&gotCode, &url)
	if errors.Is(err, pgx.ErrNoRows) {
		writeRaw(w, http.StatusNotFound, `{"error":"not found"}`)
		return
	}
	if err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Code string `json:"code"`
		URL  string `json:"url"`
	}{gotCode, url})
}

func (a *app) createLink(w http.ResponseWriter, r *http.Request) {
	var req linkReq
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil || req.URL == "" {
		writeRaw(w, http.StatusBadRequest, `{"error":"bad request"}`)
		return
	}
	code := fmt.Sprintf("gen-%d", a.linkCounter.Add(1))
	if _, err := a.pool.Exec(a.ctx, "INSERT INTO links(code, url) VALUES ($1, $2)", code, req.URL); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	writeRaw(w, http.StatusOK, `{"ok":true}`)
}

func (a *app) topLinks(w http.ResponseWriter, r *http.Request) {
	rows, err := a.pool.Query(a.ctx,
		"SELECT l.id, l.code, l.url, s.clicks, s.updated_at FROM links l JOIN link_stats s ON s.link_id = l.id ORDER BY s.clicks DESC, l.id ASC LIMIT 100")
	if err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	defer rows.Close()
	type topRow struct {
		ID        int64  `json:"id"`
		Code      string `json:"code"`
		URL       string `json:"url"`
		Clicks    int    `json:"clicks"`
		UpdatedAt int64  `json:"updated_at"`
	}
	items := make([]topRow, 0, 100)
	for rows.Next() {
		var it topRow
		if err := rows.Scan(&it.ID, &it.Code, &it.URL, &it.Clicks, &it.UpdatedAt); err != nil {
			writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
			return
		}
		items = append(items, it)
	}
	if rows.Err() != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	writeJSON(w, http.StatusOK, items)
}

func (a *app) batchWrite(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Count int `json:"count"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil || req.Count < 1 || req.Count > 100 {
		writeRaw(w, http.StatusBadRequest, `{"error":"bad request"}`)
		return
	}
	var sb strings.Builder
	sb.WriteString("INSERT INTO batch_items(n, payload) VALUES ")
	args := make([]any, 0, req.Count*2)
	for i := 0; i < req.Count; i++ {
		if i > 0 {
			sb.WriteByte(',')
		}
		fmt.Fprintf(&sb, "($%d,$%d)", 2*i+1, 2*i+2)
		args = append(args, i, fmt.Sprintf("batch-%d-%s", i, strings.Repeat("x", 32)))
	}
	if _, err := a.pool.Exec(a.ctx, sb.String(), args...); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	writeRaw(w, http.StatusOK, fmt.Sprintf(`{"ok":true,"rows":%d}`, req.Count))
}

func (a *app) queries(w http.ResponseWriter, r *http.Request) {
	count := 20
	if q := r.URL.Query().Get("count"); q != "" {
		if v, err := strconv.Atoi(q); err == nil {
			count = v
		}
	}
	if count < 1 {
		count = 1
	}
	if count > 100 {
		count = 100
	}
	batch := &pgx.Batch{}
	for i := 1; i <= count; i++ {
		batch.Queue("SELECT url FROM links WHERE code = $1", fmt.Sprintf("code-%04d", i))
	}
	br := a.pool.SendBatch(a.ctx, batch)
	var sum int64
	ok := true
	for i := 0; i < count; i++ {
		var url string
		if err := br.QueryRow().Scan(&url); err != nil {
			ok = false
			break
		}
		sum += int64(len(url))
	}
	_ = br.Close()
	if !ok {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Count int   `json:"count"`
		Sum   int64 `json:"sum"`
	}{count, sum})
}

func (a *app) transfer(w http.ResponseWriter, r *http.Request) {
	var req struct {
		From   int   `json:"from"`
		To     int   `json:"to"`
		Amount int64 `json:"amount"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil ||
		req.From < 1 || req.From > 10 || req.To < 1 || req.To > 10 ||
		req.From == req.To || req.Amount <= 0 {
		writeRaw(w, http.StatusBadRequest, `{"error":"bad request"}`)
		return
	}
	ctx := r.Context()
	tx, err := a.pool.Begin(ctx)
	if err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	defer tx.Rollback(ctx)
	aID, bID := req.From, req.To
	if aID > bID {
		aID, bID = bID, aID
	}
	var balA, balB int64
	if err := tx.QueryRow(ctx, "SELECT balance FROM accounts WHERE id = $1 FOR UPDATE", aID).Scan(&balA); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	if err := tx.QueryRow(ctx, "SELECT balance FROM accounts WHERE id = $1 FOR UPDATE", bID).Scan(&balB); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	balFrom := balA
	if req.From != aID {
		balFrom = balB
	}
	if balFrom < req.Amount {
		writeRaw(w, http.StatusBadRequest, `{"error":"insufficient"}`)
		return
	}
	if _, err := tx.Exec(ctx, "UPDATE accounts SET balance = balance - $1 WHERE id = $2", req.Amount, req.From); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	if _, err := tx.Exec(ctx, "UPDATE accounts SET balance = balance + $1 WHERE id = $2", req.Amount, req.To); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	writeRaw(w, http.StatusOK, `{"ok":true}`)
}
