package main

import (
	"errors"
	"fmt"
	"log"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/redis/go-redis/v9"
)

func mustRedis() *redis.Client {
	ropts, err := redis.ParseURL(envOr("REDIS_URL", "redis://bench-redis:6379"))
	if err != nil {
		log.Fatal(err)
	}
	return redis.NewClient(ropts)
}

func (a *app) cacheLink(w http.ResponseWriter, r *http.Request) {
	code := r.PathValue("code")
	key := "cache:link:" + code
	ctx := r.Context()
	type linkOut struct {
		Code string `json:"code"`
		URL  string `json:"url"`
	}
	if url, err := a.rdb.Get(ctx, key).Result(); err == nil {
		writeJSON(w, http.StatusOK, linkOut{Code: code, URL: url})
		return
	}
	v, err, _ := a.cacheGroup.Do(code, func() (any, error) {
		var url string
		err := a.pool.QueryRow(ctx, "SELECT url FROM links WHERE code = $1", code).Scan(&url)
		a.cacheDBQueries.Add(1)
		if err != nil {
			return "", err
		}
		_ = a.rdb.Set(ctx, key, url, 100*time.Millisecond).Err()
		return url, nil
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeRaw(w, http.StatusNotFound, `{"error":"not found"}`)
		} else {
			writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		}
		return
	}
	writeJSON(w, http.StatusOK, linkOut{Code: code, URL: v.(string)})
}

func (a *app) cacheStats(w http.ResponseWriter, r *http.Request) {
	writeRaw(w, http.StatusOK, fmt.Sprintf(`{"db_queries":%d}`, a.cacheDBQueries.Load()))
}
