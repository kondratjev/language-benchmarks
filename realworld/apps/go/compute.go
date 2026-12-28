package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"

	json "github.com/goccy/go-json"
	"github.com/gorilla/websocket"
)

const slowCalls = 3

type slowResp struct {
	Name  string `json:"name"`
	Value int    `json:"value"`
}

func hashBody(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(io.LimitReader(r.Body, 8<<20))
	if err != nil {
		writeRaw(w, http.StatusBadRequest, `{"error":"bad request"}`)
		return
	}
	sum := sha256.Sum256(body)
	writeJSON(w, http.StatusOK, struct {
		Sha256 string `json:"sha256"`
		Bytes  int    `json:"bytes"`
	}{hex.EncodeToString(sum[:]), len(body)})
}

func parseItems(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(io.LimitReader(r.Body, 4<<20))
	if err != nil {
		writeRaw(w, http.StatusBadRequest, `{"error":"bad request"}`)
		return
	}
	var items []struct {
		Value int64 `json:"value"`
	}
	if err := json.Unmarshal(body, &items); err != nil {
		writeRaw(w, http.StatusBadRequest, `{"error":"bad request"}`)
		return
	}
	var sum int64
	for _, it := range items {
		sum += it.Value
	}
	writeJSON(w, http.StatusOK, struct {
		Count int   `json:"count"`
		Sum   int64 `json:"sum"`
	}{len(items), sum})
}

func largeJSON(w http.ResponseWriter, r *http.Request) {
	type bigItem struct {
		ID     int    `json:"id"`
		Name   string `json:"name"`
		Email  string `json:"email"`
		Active bool   `json:"active"`
		Score  int    `json:"score"`
	}
	items := make([]bigItem, 2000)
	for i := range items {
		items[i] = bigItem{
			ID:     i,
			Name:   fmt.Sprintf("user-%d", i),
			Email:  fmt.Sprintf("user-%d@example.com", i),
			Active: i%2 == 0,
			Score:  (i * 37) % 1000,
		}
	}
	writeJSON(w, http.StatusOK, items)
}

func events(w http.ResponseWriter, r *http.Request) {
	fl, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.WriteHeader(http.StatusOK)
	fl.Flush()
	ticker := time.NewTicker(250 * time.Millisecond)
	defer ticker.Stop()
	for tick := 0; ; tick++ {
		if tick > 0 {
			select {
			case <-r.Context().Done():
				return
			case <-ticker.C:
			}
		}
		if _, err := fmt.Fprintf(w, "data: {\"tick\":%d}\n\n", tick); err != nil {
			return
		}
		fl.Flush()
	}
}

var wsUpgrader = websocket.Upgrader{ReadBufferSize: 1024, WriteBufferSize: 1024}

func wsEvents(w http.ResponseWriter, r *http.Request) {
	conn, err := wsUpgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer conn.Close()
	for tick := 0; ; tick++ {
		if err := conn.WriteMessage(websocket.TextMessage, []byte(fmt.Sprintf(`{"tick":%d}`, tick))); err != nil {
			return
		}
		select {
		case <-r.Context().Done():
			return
		case <-time.After(250 * time.Millisecond):
		}
	}
}

var bcastMu sync.Mutex
var bcastConns = map[*websocket.Conn]struct{}{}

func wsBroadcast(w http.ResponseWriter, r *http.Request) {
	conn, err := wsUpgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	bcastMu.Lock()
	bcastConns[conn] = struct{}{}
	bcastMu.Unlock()
	defer func() {
		bcastMu.Lock()
		delete(bcastConns, conn)
		bcastMu.Unlock()
		conn.Close()
	}()
	for {
		_, msg, err := conn.ReadMessage()
		if err != nil {
			return
		}
		bcastMu.Lock()
		for c := range bcastConns {
			_ = c.WriteMessage(websocket.TextMessage, msg)
		}
		bcastMu.Unlock()
	}
}

func (a *app) aggregate(w http.ResponseWriter, r *http.Request) {
	type result struct {
		val int
		err error
	}
	results := make(chan result, slowCalls)
	for _, name := range []string{"a", "b", "c"} {
		name := name
		go func() {
			resp, err := a.client.Get(a.slowBase + "/" + name)
			if err != nil {
				results <- result{err: err}
				return
			}
			defer resp.Body.Close()
			var sr slowResp
			if err := json.NewDecoder(resp.Body).Decode(&sr); err != nil {
				results <- result{err: err}
				return
			}
			results <- result{val: sr.Value}
		}()
	}
	sum := 0
	for i := 0; i < slowCalls; i++ {
		res := <-results
		if res.err != nil {
			writeRaw(w, http.StatusBadGateway, `{"error":"upstream error"}`)
			return
		}
		sum += res.val
	}
	writeJSON(w, http.StatusOK, struct {
		OK  bool `json:"ok"`
		Sum int  `json:"sum"`
	}{true, sum})
}
