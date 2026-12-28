// Command server implements the shared real-world benchmark HTTP API in Go.
package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"runtime/debug"
	"sync/atomic"
	"time"

	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/graphql-go/graphql"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
	"golang.org/x/sync/singleflight"
)

type app struct {
	ctx            context.Context
	pool           *pgxpool.Pool
	rdb            *redis.Client
	cacheGroup     singleflight.Group
	cacheDBQueries atomic.Uint64
	uploadFiles    [uploadSlots][2]*os.File
	uploadCounter  atomic.Uint64
	linkCounter    atomic.Uint64
	mediaCounter   atomic.Uint64
	streamChunk    []byte
	client         *http.Client
	slowBase       string
	s3Client       *s3.Client
	s3Bucket       string
	gqlSchema      graphql.Schema
}

func main() {
	debug.SetMemoryLimit(256 << 20)
	ctx := context.Background()
	pool := mustPool(ctx)
	defer pool.Close()
	rdb := mustRedis()
	defer rdb.Close()

	client := &http.Client{
		Transport: &http.Transport{
			MaxIdleConnsPerHost: 256,
			MaxIdleConns:        256,
		},
	}
	s3Client, s3Bucket := mustS3(client)

	a := &app{
		ctx:         ctx,
		pool:        pool,
		rdb:         rdb,
		uploadFiles: openUploadFiles("/tmp/upload"),
		streamChunk: makeStreamChunk(),
		slowBase:    envOr("SLOW_BASE", "http://bench-slow:9000"),
		client:      client,
		s3Client:    s3Client,
		s3Bucket:    s3Bucket,
	}

	a.gqlSchema = buildGraphQLSchema(a)

	port := envOr("PORT", "8000")
	startGrpcServer() // gRPC server-streaming ticks on :8001
	log.Fatal(http.ListenAndServe("0.0.0.0:"+port, a.routes()))
}

// routes is the complete endpoint index for this implementation.
func (a *app) routes() *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", health)
	mux.HandleFunc("GET /links/{code}", a.getLink)
	mux.HandleFunc("POST /links", a.createLink)
	mux.HandleFunc("GET /top-links", a.topLinks)
	mux.HandleFunc("POST /batch-write", a.batchWrite)
	mux.HandleFunc("GET /queries", a.queries)
	mux.HandleFunc("POST /transfer", a.transfer)
	mux.HandleFunc("GET /auth/token", authToken)
	mux.HandleFunc("GET /auth", authVerify)
	mux.HandleFunc("POST /upload", a.upload)
	mux.HandleFunc("POST /media", a.createMedia)
	mux.HandleFunc("GET /media/read", a.readMedia)
	mux.HandleFunc("GET /stream", a.stream)
	mux.HandleFunc("POST /hash", hashBody)
	mux.HandleFunc("POST /parse", parseItems)
	mux.HandleFunc("GET /nested", nestedHandler)
	mux.HandleFunc("GET /delay", delayHandler)
	mux.HandleFunc("GET /fortunes", a.fortunes)
	mux.HandleFunc("GET /large-json", gzipIfAccepted(largeJSON))
	mux.HandleFunc("GET /events", events)
	mux.HandleFunc("GET /ws", wsEvents)
	mux.HandleFunc("GET /ws-broadcast", wsBroadcast)
	mux.HandleFunc("GET /aggregate", a.aggregate)
	mux.HandleFunc("GET /cache/stats", a.cacheStats)
	mux.HandleFunc("GET /cache/{code}", a.cacheLink)
	mux.HandleFunc("GET /qr", qr)
	mux.HandleFunc("POST /password", password)
	mux.HandleFunc("POST /argon2", argon2Handler)
	mux.HandleFunc("POST /graphql", a.graphqlHandler)
	mux.HandleFunc("GET /pg-types", a.pgTypes)
	mux.HandleFunc("GET /range", a.rangeScan)
	mux.HandleFunc("GET /static.bin", staticFile)
	mux.HandleFunc("POST /csv-import", a.csvImport)
	mux.HandleFunc("GET /csv-export", csvExport)
	return mux
}

func health(w http.ResponseWriter, r *http.Request) {
	writeRaw(w, http.StatusOK, `{"ok":true}`)
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func mustPool(ctx context.Context) *pgxpool.Pool {
	dsn := envOr("DATABASE_URL", "postgres://bench:bench@bench-pg:5432/bench?sslmode=disable")
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		log.Fatal(err)
	}
	cfg.MaxConns = 20
	var pool *pgxpool.Pool
	for attempt := 0; attempt < 60; attempt++ {
		pool, err = pgxpool.NewWithConfig(ctx, cfg)
		if err == nil {
			if err = pool.Ping(ctx); err == nil {
				return pool
			}
			pool.Close()
		}
		time.Sleep(250 * time.Millisecond)
	}
	log.Fatal(err)
	return nil
}
