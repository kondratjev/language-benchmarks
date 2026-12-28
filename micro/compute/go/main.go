package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"strings"
	"time"
)

func report(name string, start time.Time, checksum any) {
	ms := time.Since(start).Seconds() * 1000.0
	fmt.Printf("{\"bench\":\"%s\",\"ms\":%.3f,\"checksum\":%q}\n", name, ms, fmt.Sprint(checksum))
}

func reportSize(name string, start time.Time, checksum any, size int) {
	ms := time.Since(start).Seconds() * 1000.0
	fmt.Printf("{\"bench\":\"%s\",\"ms\":%.3f,\"checksum\":%q,\"size\":%d}\n", name, ms, fmt.Sprint(checksum), size)
}

func reportMsSize(name string, ms float64, checksum any, size int) {
	fmt.Printf("{\"bench\":\"%s\",\"ms\":%.3f,\"checksum\":%q,\"size\":%d}\n", name, ms, fmt.Sprint(checksum), size)
}

func main() {
	only := os.Getenv("MICRO_ONLY")
	want := func(name string) bool {
		return only == "" || strings.Contains(","+only+",", ","+name+",")
	}
	if want("fib") {
		start := time.Now()
		report("fib", start, fib(fibN))
	}
	if want("sieve") {
		start := time.Now()
		report("sieve", start, sieve(sieveN))
	}
	var buf []byte
	if want("hash") || want("sha256") {
		buf = make([]byte, hashBytes)
		for i := range buf {
			buf[i] = byte(i*31 + 7)
		}
	}
	if want("hash") {
		start := time.Now()
		report("hash", start, fnv1a(buf, hashPasses))
	}
	if want("sha256") {
		start := time.Now()
		sum := sha256.Sum256(buf)
		report("sha256", start, hex.EncodeToString(sum[:]))
	}
	if want("gzip") {
		pattern := []byte(gzipPattern)
		input := make([]byte, gzipBytes)
		for i := range input {
			input[i] = pattern[i%len(pattern)]
		}
		start := time.Now()
		acc, size, out := gzipBench(input)
		ms := time.Since(start).Seconds() * 1000.0
		reportMsSize("gzip", ms, fmt.Sprintf("%d:%d", fnv1a(out, 1), acc), size)
	}
	if want("brotli") {
		pattern := []byte(gzipPattern)
		input := make([]byte, gzipBytes)
		for i := range input {
			input[i] = pattern[i%len(pattern)]
		}
		start := time.Now()
		acc, size, out := brotliBench(input)
		ms := time.Since(start).Seconds() * 1000.0
		reportMsSize("brotli", ms, fmt.Sprintf("%d:%d", fnv1a(out, 1), acc), size)
	}
	if want("regex") {
		regexBench()
	}
	if want("sort") {
		sortBench()
	}
	if want("alloc") {
		allocBench()
	}
	if want("json") {
		start := time.Now()
		report("json", start, jsonBench())
	}
	if want("msgpack") {
		start := time.Now()
		report("msgpack", start, msgpackBench())
	}
	if want("spawn") {
		spawnBench()
	}
	if want("dot") {
		dotBench()
	}
	if want("lru") {
		lruBench()
	}
	if want("ed25519") {
		ed25519Bench()
	}
	if want("base64") {
		base64Bench()
	}
	if want("html") {
		htmlBench()
	}
	if want("hmac") {
		hmacBench()
	}
	if want("matmul") {
		matmulBench()
	}
	if want("aesgcm") {
		aesBench()
	}
	if want("url") {
		urlBench()
	}
	if want("datetime") {
		start := time.Now()
		report("datetime", start, datetimeBench())
	}
	if want("bigint") {
		start := time.Now()
		report("bigint", start, bigintBench())
	}
	if want("jsonschema") {
		start := time.Now()
		report("jsonschema", start, jsonschemaBench())
	}
	if want("ndjson") {
		ndjsonPath := "data/events.ndjson"
		if len(os.Args) > 1 {
			ndjsonPath = os.Args[1]
		}
		ndjsonBench(ndjsonPath)
	}
}
