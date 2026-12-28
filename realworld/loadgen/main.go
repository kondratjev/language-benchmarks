package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/hmac"
	crand "crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"math"
	"math/rand/v2"
	"net"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	eventspb "rwtools/loadgen/events"

	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
)

// Linger 0 on every dial: close with RST instead of FIN so repeated
// 5000-conn bursts (sse/ws/grpc/sweep) don't exhaust TIME_WAIT ports
// in the loadgen netns (streams are cancelled via ctx before close).
var lingerDialer = &net.Dialer{
	Timeout: 10 * time.Second,
	Control: func(_, _ string, c syscall.RawConn) error {
		return c.Control(func(fd uintptr) {
			_ = syscall.SetsockoptLinger(int(fd), syscall.SOL_SOCKET, syscall.SO_LINGER, &syscall.Linger{Onoff: 1, Linger: 0})
		})
	},
}

type result struct {
	Requests int64   `json:"requests"`
	RPS      float64 `json:"rps"`
	Errors   int64   `json:"errors"`
	MeanMs   float64 `json:"mean_ms"`
	P50Ms    float64 `json:"p50_ms"`
	P95Ms    float64 `json:"p95_ms"`
	P99Ms    float64 `json:"p99_ms"`
}

func runPhase(url, method string, body []byte, contentType, auth string, concurrency int, duration time.Duration, expectBytes, minBytes, keys, hotEvery int, acceptEncoding, expectEncoding string) ([]float64, int64, float64) {
	deadline := time.Now().Add(duration)
	var mu sync.Mutex
	var all []float64
	var errors int64
	var wg sync.WaitGroup
	var keyCounter atomic.Uint64
	var hotCounter atomic.Uint64
	phaseStart := time.Now()

	for i := 0; i < concurrency; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			tr := &http.Transport{DialContext: lingerDialer.DialContext,
				MaxIdleConns:        concurrency,
				MaxIdleConnsPerHost: concurrency,
				MaxConnsPerHost:     concurrency,
				DisableCompression:  true,
				ForceAttemptHTTP2:   false,
			}
			client := &http.Client{Transport: tr, Timeout: 10 * time.Second}
			local := make([]float64, 0, 4096)
			var localErrs int64
			for time.Now().Before(deadline) {
				t0 := time.Now()
				var reader io.Reader
				if len(body) > 0 {
					reader = bytes.NewReader(body)
				}
				target := url
				if keys > 0 {
					// Hot-key override uses its own counter; the rotating
					// counter advances only on non-hot requests so all
					// `keys` keys are covered (sharing one counter would
					// confine rotation to keys of one parity).
					if hotEvery > 0 && hotCounter.Add(1)%uint64(hotEvery) == 0 {
						target = fmt.Sprintf(url, 1)
					} else {
						k := keyCounter.Add(1)
						target = fmt.Sprintf(url, k%uint64(keys)+1)
					}
				}
				req, err := http.NewRequest(method, target, reader)
				if err != nil {
					localErrs++
					continue
				}
				if len(body) > 0 && contentType != "" {
					req.Header.Set("Content-Type", contentType)
				}
				if auth != "" {
					req.Header.Set("Authorization", auth)
				}
				if acceptEncoding != "" {
					req.Header.Set("Accept-Encoding", acceptEncoding)
				}
				resp, err := client.Do(req)
				if err != nil {
					localErrs++
					local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
					continue
				}
				n, copyErr := io.Copy(io.Discard, resp.Body)
				resp.Body.Close()
				if copyErr != nil || resp.StatusCode != 200 || (expectBytes > 0 && n != int64(expectBytes)) || (minBytes > 0 && n < int64(minBytes)) || (expectEncoding != "" && resp.Header.Get("Content-Encoding") != expectEncoding) {
					localErrs++
				}
				local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
			}
			tr.CloseIdleConnections()
			mu.Lock()
			all = append(all, local...)
			errors += localErrs
			mu.Unlock()
		}()
	}
	wg.Wait()
	return all, errors, time.Since(phaseStart).Seconds()
}

func runAuthFlowPhase(base string, concurrency int, duration time.Duration) ([]float64, int64, float64) {
	base = strings.TrimRight(base, "/")
	deadline := time.Now().Add(duration)
	var mu sync.Mutex
	var all []float64
	var errors int64
	var wg sync.WaitGroup
	phaseStart := time.Now()
	for i := 0; i < concurrency; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			tr := &http.Transport{DialContext: lingerDialer.DialContext,
				MaxIdleConns:        concurrency,
				MaxIdleConnsPerHost: concurrency,
				MaxConnsPerHost:     concurrency,
				DisableCompression:  true,
				ForceAttemptHTTP2:   false,
			}
			client := &http.Client{Transport: tr, Timeout: 10 * time.Second}
			local := make([]float64, 0, 4096)
			var localErrs int64
			for time.Now().Before(deadline) {
				t0 := time.Now()
				tokReq, err := http.NewRequest("GET", base+"/auth/token", nil)
				if err != nil {
					localErrs++
					local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
					continue
				}
				resp, err := client.Do(tokReq)
				if err != nil {
					localErrs++
					local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
					continue
				}
				tokenBody, readErr := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
				resp.Body.Close()
				if readErr != nil || resp.StatusCode != 200 {
					localErrs++
					local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
					continue
				}
				var tok struct {
					Token string `json:"token"`
				}
				if json.Unmarshal(tokenBody, &tok) != nil || tok.Token == "" {
					localErrs++
					local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
					continue
				}
				verReq, err := http.NewRequest("GET", base+"/auth", nil)
				if err != nil {
					localErrs++
					local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
					continue
				}
				verReq.Header.Set("Authorization", "Bearer "+tok.Token)
				verResp, err := client.Do(verReq)
				if err != nil {
					localErrs++
					local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
					continue
				}
				_, copyErr := io.Copy(io.Discard, verResp.Body)
				verResp.Body.Close()
				if copyErr != nil || verResp.StatusCode != 200 {
					localErrs++
				}
				local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
			}
			tr.CloseIdleConnections()
			mu.Lock()
			all = append(all, local...)
			errors += localErrs
			mu.Unlock()
		}()
	}
	wg.Wait()
	return all, errors, time.Since(phaseStart).Seconds()
}

// Range scan: zipfian start id over the seeded links ids 1..20000, uniform
// len 1..100, 5% inserts via POST /links. Validates row count and first id.
func runRangePhase(base string, concurrency int, duration time.Duration) ([]float64, int64, float64) {
	base = strings.TrimRight(base, "/")
	deadline := time.Now().Add(duration)
	var mu sync.Mutex
	var all []float64
	var errors int64
	var wg sync.WaitGroup
	var insCounter atomic.Uint64
	phaseStart := time.Now()
	for i := 0; i < concurrency; i++ {
		wg.Add(1)
		go func(worker int) {
			defer wg.Done()
			tr := &http.Transport{DialContext: lingerDialer.DialContext,
				MaxIdleConns:        concurrency,
				MaxIdleConnsPerHost: concurrency,
				MaxConnsPerHost:     concurrency,
				DisableCompression:  true,
				ForceAttemptHTTP2:   false,
			}
			client := &http.Client{Transport: tr, Timeout: 10 * time.Second}
			rng := rand.New(rand.NewPCG(uint64(time.Now().UnixNano())^uint64(worker*7919+1), uint64(worker+1)))
			zipf := rand.NewZipf(rng, 1.1, 1, 19900)
			local := make([]float64, 0, 4096)
			var localErrs int64
			record := func(t0 time.Time, bad bool) {
				if bad {
					localErrs++
				}
				local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
			}
			for time.Now().Before(deadline) {
				t0 := time.Now()
				if rng.Float64() < 0.05 {
					n := insCounter.Add(1)
					body := []byte(fmt.Sprintf(`{"url":"https://example.com/range-%d"}`, n))
					req, err := http.NewRequest("POST", base+"/links", bytes.NewReader(body))
					if err != nil {
						record(t0, true)
						continue
					}
					req.Header.Set("Content-Type", "application/json")
					resp, err := client.Do(req)
					if err != nil {
						record(t0, true)
						continue
					}
					_, _ = io.Copy(io.Discard, resp.Body)
					resp.Body.Close()
					record(t0, resp.StatusCode != 200)
					continue
				}
				start := int(zipf.Uint64()) + 1
				length := rng.IntN(100) + 1
				target := fmt.Sprintf("%s/range?start=%d&len=%d", base, start, length)
				req, err := http.NewRequest("GET", target, nil)
				if err != nil {
					record(t0, true)
					continue
				}
				resp, err := client.Do(req)
				if err != nil {
					record(t0, true)
					continue
				}
				bodyBytes, readErr := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
				resp.Body.Close()
				var rows []struct {
					ID int64 `json:"id"`
				}
				bad := readErr != nil || resp.StatusCode != 200 || json.Unmarshal(bodyBytes, &rows) != nil ||
					len(rows) != length || rows[0].ID != int64(start)
				record(t0, bad)
			}
			tr.CloseIdleConnections()
			mu.Lock()
			all = append(all, local...)
			errors += localErrs
			mu.Unlock()
		}(i)
	}
	wg.Wait()
	return all, errors, time.Since(phaseStart).Seconds()
}

// Latency floor: paced closed-loop at a fixed offered rate. Each worker
// sleeps until its next slot (interval = concurrency/rate), so the offered
// load stays at the target rate without saturating the server; only the
// request time itself is recorded.
func runFloorPhase(url string, concurrency, rate int, duration time.Duration) ([]float64, int64, float64) {
	deadline := time.Now().Add(duration)
	phaseStart := time.Now()
	interval := time.Duration(float64(concurrency) / float64(rate) * float64(time.Second))
	var mu sync.Mutex
	var all []float64
	var errors int64
	var wg sync.WaitGroup
	for i := 0; i < concurrency; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			tr := &http.Transport{DialContext: lingerDialer.DialContext,
				MaxIdleConns:        concurrency,
				MaxIdleConnsPerHost: concurrency,
				MaxConnsPerHost:     concurrency,
				DisableCompression:  true,
				ForceAttemptHTTP2:   false,
			}
			client := &http.Client{Transport: tr, Timeout: 10 * time.Second}
			local := make([]float64, 0, 4096)
			var localErrs int64
			next := time.Now()
			for time.Now().Before(deadline) {
				if wait := time.Until(next); wait > 0 {
					time.Sleep(wait)
				}
				if time.Since(next) > interval {
					next = time.Now() // fell behind: skip missed slots, no burst catch-up
				}
				t0 := time.Now()
				resp, err := client.Get(url)
				if err != nil {
					localErrs++
					local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
					next = next.Add(interval)
					continue
				}
				_, _ = io.Copy(io.Discard, resp.Body)
				resp.Body.Close()
				if resp.StatusCode != 200 {
					localErrs++
				}
				local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
				next = next.Add(interval)
			}
			tr.CloseIdleConnections()
			mu.Lock()
			all = append(all, local...)
			errors += localErrs
			mu.Unlock()
		}()
	}
	wg.Wait()
	return all, errors, time.Since(phaseStart).Seconds()
}

func emitResult(latencies []float64, errors int64, elapsed float64) {
	sort.Float64s(latencies)
	var sum float64
	for _, v := range latencies {
		sum += v
	}
	res := result{Requests: int64(len(latencies)), Errors: errors, P50Ms: percentile(latencies, 50), P95Ms: percentile(latencies, 95), P99Ms: percentile(latencies, 99)}
	if elapsed > 0 {
		res.RPS = float64(len(latencies)) / elapsed
	}
	if len(latencies) > 0 {
		res.MeanMs = sum / float64(len(latencies))
	}
	out, _ := json.Marshal(res)
	fmt.Println(string(out))
}

func percentile(sorted []float64, p float64) float64 {
	if len(sorted) == 0 {
		return 0
	}
	idx := int(math.Ceil(p/100.0*float64(len(sorted)))) - 1
	if idx < 0 {
		idx = 0
	}
	if idx >= len(sorted) {
		idx = len(sorted) - 1
	}
	return sorted[idx]
}

type routeStats struct {
	Requests int64   `json:"requests"`
	Errors   int64   `json:"errors"`
	MeanMs   float64 `json:"mean_ms"`
	P50Ms    float64 `json:"p50_ms"`
	P95Ms    float64 `json:"p95_ms"`
	P99Ms    float64 `json:"p99_ms"`
}

func runTxPhase(base string, concurrency int, duration time.Duration) result {
	base = strings.TrimRight(base, "/")
	deadline := time.Now().Add(duration)
	var mu sync.Mutex
	var all []float64
	var errors int64
	var wg sync.WaitGroup
	phaseStart := time.Now()
	for worker := 0; worker < concurrency; worker++ {
		wg.Add(1)
		go func(workerID int) {
			defer wg.Done()
			rng := rand.New(rand.NewPCG(uint64(workerID)+1000, 42))
			tr := &http.Transport{DialContext: lingerDialer.DialContext,
				MaxIdleConns:        concurrency,
				MaxIdleConnsPerHost: concurrency,
				MaxConnsPerHost:     concurrency,
				DisableCompression:  true,
				ForceAttemptHTTP2:   false,
			}
			client := &http.Client{Transport: tr, Timeout: 10 * time.Second}
			local := make([]float64, 0, 4096)
			var localErrs int64
			for time.Now().Before(deadline) {
				from := rng.IntN(10) + 1
				to := rng.IntN(9) + 1
				if to >= from {
					to++
				}
				body := fmt.Sprintf(`{"from":%d,"to":%d,"amount":1}`, from, to)
				t0 := time.Now()
				req, err := http.NewRequest("POST", base+"/transfer", bytes.NewReader([]byte(body)))
				if err != nil {
					localErrs++
					local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
					continue
				}
				req.Header.Set("Content-Type", "application/json")
				resp, err := client.Do(req)
				if err != nil {
					localErrs++
					local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
					continue
				}
				_, copyErr := io.Copy(io.Discard, resp.Body)
				resp.Body.Close()
				if copyErr != nil || resp.StatusCode != 200 {
					localErrs++
				}
				local = append(local, float64(time.Since(t0).Nanoseconds())/1e6)
			}
			tr.CloseIdleConnections()
			mu.Lock()
			all = append(all, local...)
			errors += localErrs
			mu.Unlock()
		}(worker)
	}
	wg.Wait()
	elapsed := time.Since(phaseStart).Seconds()
	sort.Float64s(all)
	var sum float64
	for _, v := range all {
		sum += v
	}
	res := result{Requests: int64(len(all)), Errors: errors, P50Ms: percentile(all, 50), P95Ms: percentile(all, 95), P99Ms: percentile(all, 99)}
	if elapsed > 0 {
		res.RPS = float64(len(all)) / elapsed
	}
	if len(all) > 0 {
		res.MeanMs = sum / float64(len(all))
	}
	return res
}

type mixResult struct {
	Requests int64      `json:"requests"`
	RPS      float64    `json:"rps"`
	Errors   int64      `json:"errors"`
	MeanMs   float64    `json:"mean_ms"`
	P50Ms    float64    `json:"p50_ms"`
	P95Ms    float64    `json:"p95_ms"`
	P99Ms    float64    `json:"p99_ms"`
	Read     routeStats `json:"read"`
	Cache    routeStats `json:"cache"`
	Write    routeStats `json:"write"`
	QR       routeStats `json:"qr"`
}

func statsFor(vals []float64, errs int64) routeStats {
	st := routeStats{Requests: int64(len(vals)), Errors: errs}
	if len(vals) == 0 {
		return st
	}
	sort.Float64s(vals)
	var sum float64
	for _, v := range vals {
		sum += v
	}
	st.MeanMs = sum / float64(len(vals))
	st.P50Ms = percentile(vals, 50)
	st.P95Ms = percentile(vals, 95)
	st.P99Ms = percentile(vals, 99)
	return st
}

const mixWriteBody = `{"url":"https://example.com/new"}`

func runMixedPhase(base string, concurrency int, duration time.Duration) mixResult {
	base = strings.TrimRight(base, "/")
	deadline := time.Now().Add(duration)
	var mu sync.Mutex
	var readAll, cacheAll, writeAll, qrAll []float64
	var errs int64
	var readErrsAll, cacheErrsAll, writeErrsAll, qrErrsAll int64
	var wg sync.WaitGroup
	phaseStart := time.Now()

	for worker := 0; worker < concurrency; worker++ {
		wg.Add(1)
		go func(workerID int) {
			defer wg.Done()
			rng := rand.New(rand.NewPCG(uint64(workerID)+1, 42))
			tr := &http.Transport{DialContext: lingerDialer.DialContext,
				MaxIdleConns:        concurrency,
				MaxIdleConnsPerHost: concurrency,
				MaxConnsPerHost:     concurrency,
				DisableCompression:  true,
				ForceAttemptHTTP2:   false,
			}
			client := &http.Client{Transport: tr, Timeout: 10 * time.Second}
			readLat := make([]float64, 0, 4096)
			cacheLat := make([]float64, 0, 1024)
			writeLat := make([]float64, 0, 1024)
			qrLat := make([]float64, 0, 512)
			var localErrs int64
			var readErrs, cacheErrs, writeErrs, qrErrs int64
			do := func(method, url string, body []byte, contentType string) (float64, bool) {
				t0 := time.Now()
				var reader io.Reader
				if len(body) > 0 {
					reader = bytes.NewReader(body)
				}
				req, err := http.NewRequest(method, url, reader)
				if err != nil {
					return float64(time.Since(t0).Nanoseconds()) / 1e6, false
				}
				if len(body) > 0 && contentType != "" {
					req.Header.Set("Content-Type", contentType)
				}
				resp, err := client.Do(req)
				if err != nil {
					return float64(time.Since(t0).Nanoseconds()) / 1e6, false
				}
				_, copyErr := io.Copy(io.Discard, resp.Body)
				resp.Body.Close()
				elapsed := float64(time.Since(t0).Nanoseconds()) / 1e6
				return elapsed, copyErr == nil && resp.StatusCode == 200
			}
			for time.Now().Before(deadline) {
				roll := rng.IntN(100)
				var elapsed float64
				var ok bool
				switch {
				case roll < 70:
					elapsed, ok = do("GET", base+"/links/code-0001", nil, "")
					readLat = append(readLat, elapsed)
					if !ok {
						readErrs++
					}
				case roll < 85:
					elapsed, ok = do("GET", base+"/cache/code-0001", nil, "")
					cacheLat = append(cacheLat, elapsed)
					if !ok {
						cacheErrs++
					}
				case roll < 95:
					elapsed, ok = do("POST", base+"/links", []byte(mixWriteBody), "application/json")
					writeLat = append(writeLat, elapsed)
					if !ok {
						writeErrs++
					}
				default:
					elapsed, ok = do("GET", base+"/qr", nil, "")
					qrLat = append(qrLat, elapsed)
					if !ok {
						qrErrs++
					}
				}
				if !ok {
					localErrs++
				}
			}
			tr.CloseIdleConnections()
			mu.Lock()
			readAll = append(readAll, readLat...)
			cacheAll = append(cacheAll, cacheLat...)
			writeAll = append(writeAll, writeLat...)
			qrAll = append(qrAll, qrLat...)
			errs += localErrs
			readErrsAll += readErrs
			cacheErrsAll += cacheErrs
			writeErrsAll += writeErrs
			qrErrsAll += qrErrs
			mu.Unlock()
		}(worker)
	}
	wg.Wait()
	elapsed := time.Since(phaseStart).Seconds()
	readSt := statsFor(readAll, readErrsAll)
	cacheSt := statsFor(cacheAll, cacheErrsAll)
	writeSt := statsFor(writeAll, writeErrsAll)
	qrSt := statsFor(qrAll, qrErrsAll)
	total := readSt.Requests + cacheSt.Requests + writeSt.Requests + qrSt.Requests
	res := mixResult{
		Requests: total,
		Errors:   errs,
		Read:     readSt,
		Cache:    cacheSt,
		Write:    writeSt,
		QR:       qrSt,
		MeanMs:   readSt.MeanMs,
		P50Ms:    readSt.P50Ms,
		P95Ms:    readSt.P95Ms,
		P99Ms:    readSt.P99Ms,
	}
	if elapsed > 0 {
		res.RPS = float64(total) / elapsed
	}
	return res
}

type sseResult struct {
	Requests int64   `json:"requests"`
	Errors   int64   `json:"errors"`
	RPS      float64 `json:"rps"`
	MeanMs   float64 `json:"mean_ms"`
	P50Ms    float64 `json:"p50_ms"`
	P95Ms    float64 `json:"p95_ms"`
	P99Ms    float64 `json:"p99_ms"`
	Events   int64   `json:"events"`
	Conns    int64   `json:"conns"`
}

func sseTick(line string) int {
	const marker = "\"tick\":"
	i := strings.Index(line, marker)
	if i < 0 {
		return -1
	}
	rest := line[i+len(marker):]
	end := strings.IndexByte(rest, '}')
	if end < 0 {
		return -1
	}
	n, err := strconv.Atoi(strings.TrimSpace(rest[:end]))
	if err != nil {
		return -1
	}
	return n
}

// Minimal stdlib WebSocket client for the ws scenario: server frames are
// unmasked; the client only ever sends masked pong replies to pings.
type wsConn struct {
	conn net.Conn
	r    *bufio.Reader
}

// readLineLimited reads one newline-terminated line, failing past max bytes
// so a broken peer flooding without newlines cannot OOM the loadgen.
func readLineLimited(br *bufio.Reader, max int) (string, error) {
	var buf []byte
	for {
		frag, err := br.ReadSlice('\n')
		buf = append(buf, frag...)
		if len(buf) > max {
			return "", fmt.Errorf("line exceeds %d bytes", max)
		}
		if err == bufio.ErrBufferFull {
			continue
		}
		return string(buf), err
	}
}

func wsDial(rawurl string) (*wsConn, error) {
	u, err := url.Parse(rawurl)
	if err != nil {
		return nil, err
	}
	addr := u.Host
	if !strings.Contains(addr, ":") {
		addr += ":80"
	}
	c, err := lingerDialer.DialContext(context.Background(), "tcp", addr)
	if err != nil {
		return nil, err
	}
	// Bound the handshake: a peer that accepts TCP but never answers
	// must not leak this goroutine/conn into the measured phase.
	c.SetDeadline(time.Now().Add(15 * time.Second))
	var key [16]byte
	if _, err := crand.Read(key[:]); err != nil {
		c.Close()
		return nil, err
	}
	wsKey := base64.StdEncoding.EncodeToString(key[:])
	path := u.Path
	if path == "" {
		path = "/"
	}
	if u.RawQuery != "" {
		path += "?" + u.RawQuery
	}
	if _, err := fmt.Fprintf(c, "GET %s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n", path, u.Host, wsKey); err != nil {
		c.Close()
		return nil, err
	}
	br := bufio.NewReader(c)
	first := true
	for {
		line, rerr := readLineLimited(br, 1<<20)
		if rerr != nil {
			c.Close()
			return nil, rerr
		}
		if first {
			first = false
			if !strings.Contains(line, "101") {
				c.Close()
				return nil, fmt.Errorf("upgrade refused: %s", strings.TrimSpace(line))
			}
			continue
		}
		if strings.HasPrefix(line, "Sec-WebSocket-Accept:") {
			want := wsAcceptKey(wsKey)
			if strings.TrimSpace(strings.TrimPrefix(line, "Sec-WebSocket-Accept:")) != want {
				c.Close()
				return nil, fmt.Errorf("bad Sec-WebSocket-Accept")
			}
		}
		if line == "\r\n" {
			break
		}
	}
	c.SetDeadline(time.Time{})
	return &wsConn{c, br}, nil
}

// readText returns the next text payload, answering pings with pongs.
func wsAcceptKey(key string) string {
	h := sha1.Sum([]byte(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	return base64.StdEncoding.EncodeToString(h[:])
}

func (w *wsConn) readText() (string, error) {
	for {
		var hdr [2]byte
		if _, err := io.ReadFull(w.r, hdr[:]); err != nil {
			return "", err
		}
		opcode := hdr[0] & 0x0f
		masked := hdr[1]&0x80 != 0
		ln := uint64(hdr[1] & 0x7f)
		if ln == 126 {
			var ext [2]byte
			if _, err := io.ReadFull(w.r, ext[:]); err != nil {
				return "", err
			}
			ln = uint64(binary.BigEndian.Uint16(ext[:]))
		} else if ln == 127 {
			var ext [8]byte
			if _, err := io.ReadFull(w.r, ext[:]); err != nil {
				return "", err
			}
			ln = binary.BigEndian.Uint64(ext[:])
		}
		if ln > 1<<20 {
			return "", fmt.Errorf("frame too large: %d bytes", ln)
		}
		var mask [4]byte
		if masked {
			if _, err := io.ReadFull(w.r, mask[:]); err != nil {
				return "", err
			}
		}
		payload := make([]byte, ln)
		if _, err := io.ReadFull(w.r, payload); err != nil {
			return "", err
		}
		if masked {
			for i := range payload {
				payload[i] ^= mask[i%4]
			}
		}
		switch opcode {
		case 1, 2:
			return string(payload), nil
		case 9:
			if err := w.sendPong(payload); err != nil {
				return "", err
			}
		case 8:
			return "", fmt.Errorf("ws closed by server")
		}
	}
}

func (w *wsConn) sendPong(payload []byte) error {
	if len(payload) > 125 {
		payload = payload[:125]
	}
	var mask [4]byte
	if _, err := crand.Read(mask[:]); err != nil {
		return err
	}
	frame := make([]byte, 0, 6+len(payload))
	frame = append(frame, 0x8A, 0x80|byte(len(payload)))
	frame = append(frame, mask[:]...)
	for i, b := range payload {
		frame = append(frame, b^mask[i%4])
	}
	_, err := w.conn.Write(frame)
	return err
}

func (w *wsConn) sendText(payload string) error {
	var mask [4]byte
	if _, err := crand.Read(mask[:]); err != nil {
		return err
	}
	frame := make([]byte, 0, 6+len(payload))
	frame = append(frame, 0x81)
	if len(payload) < 126 {
		frame = append(frame, 0x80|byte(len(payload)))
	} else {
		frame = append(frame, 0x80|126, byte(len(payload)>>8), byte(len(payload)))
	}
	frame = append(frame, mask[:]...)
	for i := 0; i < len(payload); i++ {
		frame = append(frame, payload[i]^mask[i%4])
	}
	_, err := w.conn.Write(frame)
	return err
}

// WS broadcast: establish C connections, barrier-release, every connection
// sends one bcast-i message; the server fans it out to all (including the
// sender). Latency per connection = barrier release → all C messages
// received; connections incomplete by the deadline count as errors.
func runWsBroadcastPhase(rawurl string, concurrency int, duration time.Duration) ([]float64, int64, float64) {
	phaseStart := time.Now()
	var wgEst sync.WaitGroup
	barrier := make(chan struct{})
	var barrierAt atomic.Int64
	var wg sync.WaitGroup
	var mu sync.Mutex
	var latencies []float64
	var errs int64
	for i := 0; i < concurrency; i++ {
		wgEst.Add(1)
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			var established atomic.Bool
			signaled := false
			var ws *wsConn
			watchdog := time.AfterFunc(15*time.Second, func() {
				if !established.Load() && ws != nil {
					ws.conn.Close()
				}
			})
			defer watchdog.Stop()
			defer func() {
				if !signaled {
					wgEst.Done()
				}
				if !established.Load() {
					atomic.AddInt64(&errs, 1)
				}
			}()
			type dialRes struct {
				c   *wsConn
				err error
			}
			ch := make(chan dialRes, 1)
			go func() {
				c, err := wsDial(rawurl)
				ch <- dialRes{c, err}
			}()
			select {
			case dr := <-ch:
				if dr.err != nil {
					return
				}
				ws = dr.c
			case <-time.After(15 * time.Second):
				return
			}
			defer ws.conn.Close()
			established.Store(true)
			signaled = true
			wgEst.Done()
			<-barrier
			startMs := barrierAt.Load()
			_ = ws.conn.SetReadDeadline(time.UnixMilli(startMs).Add(duration))
			if err := ws.sendText(fmt.Sprintf("bcast-%d", idx)); err != nil {
				atomic.AddInt64(&errs, 1)
				return
			}
			received := 0
			for received < concurrency {
				if _, err := ws.readText(); err != nil {
					atomic.AddInt64(&errs, 1)
					return
				}
				received++
			}
			mu.Lock()
			latencies = append(latencies, float64(time.Now().UnixMilli()-startMs))
			mu.Unlock()
		}(i)
	}
	go func() {
		wgEst.Wait()
		barrierAt.Store(time.Now().UnixMilli())
		close(barrier)
	}()
	wg.Wait()
	return latencies, errs, time.Since(phaseStart).Seconds()
}

func runWsPhase(url string, concurrency int, duration time.Duration) sseResult {
	var wgEst sync.WaitGroup
	barrier := make(chan struct{})
	var barrierAtMs atomic.Int64
	start := time.Now()
	var wg sync.WaitGroup
	var mu sync.Mutex
	var ttfb []float64
	var events int64
	var errs int64
	for i := 0; i < concurrency; i++ {
		wgEst.Add(1)
		wg.Add(1)
		go func() {
			defer wg.Done()
			var established atomic.Bool
			signaled := false
			var ws *wsConn
			// Watchdog closes on failed establishment (also unblocks a
			// dial/handshake stuck behind a full accept queue).
			watchdog := time.AfterFunc(15*time.Second, func() {
				if !established.Load() && ws != nil {
					ws.conn.Close()
				}
			})
			defer watchdog.Stop()
			defer func() {
				if !signaled {
					wgEst.Done()
				}
				if !established.Load() {
					atomic.AddInt64(&errs, 1)
				}
			}()
			// Dial in a helper goroutine so the watchdog can also abort a
			// handshake blocked inside wsDial.
			type dialRes struct {
				c   *wsConn
				err error
			}
			ch := make(chan dialRes, 1)
			go func() {
				c, err := wsDial(url)
				ch <- dialRes{c, err}
			}()
			select {
			case dr := <-ch:
				if dr.err != nil {
					return
				}
				ws = dr.c
			case <-time.After(15 * time.Second):
				return
			}
			defer ws.conn.Close()
			first, err := ws.readText()
			if err != nil {
				return
			}
			firstMs := float64(time.Since(start).Microseconds()) / 1000.0
			mu.Lock()
			ttfb = append(ttfb, firstMs)
			mu.Unlock()
			established.Store(true)
			signaled = true
			wgEst.Done()
			<-barrier
			barrierMs := barrierAtMs.Load() - int64(firstMs)
			timer := time.AfterFunc(duration, func() { ws.conn.Close() })
			defer timer.Stop()
			var ev int64
			if tick := sseTick(first); tick >= 0 && int64(tick)*250 > barrierMs {
				ev++
			}
			for {
				msg, rerr := ws.readText()
				if tick := sseTick(msg); tick >= 0 && int64(tick)*250 > barrierMs {
					ev++
				}
				if rerr != nil {
					break
				}
			}
			mu.Lock()
			events += ev
			mu.Unlock()
		}()
	}
	go func() {
		wgEst.Wait()
		barrierAtMs.Store(time.Since(start).Milliseconds())
		close(barrier)
	}()
	wg.Wait()
	st := statsFor(ttfb, 0)
	res := sseResult{
		Requests: int64(len(ttfb)),
		Errors:   errs,
		MeanMs:   st.MeanMs,
		P50Ms:    st.P50Ms,
		P95Ms:    st.P95Ms,
		P99Ms:    st.P99Ms,
		Events:   events,
		Conns:    int64(len(ttfb)),
	}
	if duration > 0 {
		res.RPS = float64(events) / duration.Seconds()
	}
	return res
}

func runGrpcUnaryPhase(rawurl string, concurrency int, duration time.Duration) ([]float64, int64, float64) {
	u, err := url.Parse(rawurl)
	target := rawurl
	if err == nil && u.Host != "" {
		target = u.Host
	}
	deadline := time.Now().Add(duration)
	phaseStart := time.Now()
	var mu sync.Mutex
	var all []float64
	var errors int64
	var wg sync.WaitGroup
	for w := 0; w < concurrency; w++ {
		wg.Add(1)
		go func(w int) {
			defer wg.Done()
			cc, err := grpc.NewClient(target,
				grpc.WithTransportCredentials(insecure.NewCredentials()),
				grpc.WithContextDialer(func(ctx context.Context, addr string) (net.Conn, error) {
					var d net.Dialer
					d.Control = func(_, _ string, c syscall.RawConn) error {
						return c.Control(func(fd uintptr) {
							_ = syscall.SetsockoptLinger(int(fd), syscall.SOL_SOCKET, syscall.SO_LINGER, &syscall.Linger{Onoff: 1, Linger: 0})
						})
					}
					return d.DialContext(ctx, "tcp", addr)
				}))
			if err != nil {
				atomic.AddInt64(&errors, 1)
				return
			}
			defer cc.Close()
			client := eventspb.NewEventStreamClient(cc)
			local := make([]float64, 0, 4096)
			var localErrs int64
			var seq int64 = int64(w) * 1000000
			for time.Now().Before(deadline) {
				seq++
				req := &eventspb.UnaryRequest{Id: seq, N: seq}
				t0 := time.Now()
				ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
				resp, err := client.Unary(ctx, req)
				cancel()
				if err != nil || resp == nil || resp.Id != req.Id || resp.Result != req.Id*31+req.N {
					localErrs++
					time.Sleep(2 * time.Millisecond)
					continue
				}
				local = append(local, float64(time.Since(t0).Microseconds())/1000.0)
			}
			mu.Lock()
			all = append(all, local...)
			errors += localErrs
			mu.Unlock()
		}(w)
	}
	wg.Wait()
	return all, errors, time.Since(phaseStart).Seconds()
}

// Client-streaming: closed loop Upload calls, 10 chunks n=1..10 per call,
// expects count=10 sum=55.
func runGrpcClientStreamPhase(rawurl string, concurrency int, duration time.Duration) ([]float64, int64, float64) {
	u, err := url.Parse(rawurl)
	target := rawurl
	if err == nil && u.Host != "" {
		target = u.Host
	}
	deadline := time.Now().Add(duration)
	phaseStart := time.Now()
	var mu sync.Mutex
	var all []float64
	var errors int64
	var wg sync.WaitGroup
	for w := 0; w < concurrency; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			cc, err := grpc.NewClient(target,
				grpc.WithTransportCredentials(insecure.NewCredentials()),
				grpc.WithContextDialer(func(ctx context.Context, addr string) (net.Conn, error) {
					var d net.Dialer
					d.Control = func(_, _ string, c syscall.RawConn) error {
						return c.Control(func(fd uintptr) {
							_ = syscall.SetsockoptLinger(int(fd), syscall.SOL_SOCKET, syscall.SO_LINGER, &syscall.Linger{Onoff: 1, Linger: 0})
						})
					}
					return d.DialContext(ctx, "tcp", addr)
				}))
			if err != nil {
				atomic.AddInt64(&errors, 1)
				return
			}
			defer cc.Close()
			client := eventspb.NewEventStreamClient(cc)
			local := make([]float64, 0, 4096)
			var localErrs int64
			for time.Now().Before(deadline) {
				t0 := time.Now()
				ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
				stream, err := client.Upload(ctx)
				if err == nil {
					for n := int64(1); n <= 10 && err == nil; n++ {
						err = stream.Send(&eventspb.Chunk{N: n})
					}
				}
				var resp *eventspb.UploadSummary
				if err == nil {
					resp, err = stream.CloseAndRecv()
				}
				cancel()
				if err != nil || resp == nil || resp.Count != 10 || resp.Sum != 55 {
					localErrs++
					time.Sleep(2 * time.Millisecond)
					continue
				}
				local = append(local, float64(time.Since(t0).Microseconds())/1000.0)
			}
			mu.Lock()
			all = append(all, local...)
			errors += localErrs
			mu.Unlock()
		}()
	}
	wg.Wait()
	return all, errors, time.Since(phaseStart).Seconds()
}

func runGrpcPhase(rawurl string, concurrency int, duration time.Duration) sseResult {
	u, err := url.Parse(rawurl)
	target := rawurl
	if err == nil && u.Host != "" {
		target = u.Host
	}
	var wgEst sync.WaitGroup
	barrier := make(chan struct{})
	var barrierAtMs atomic.Int64
	start := time.Now()
	var wg sync.WaitGroup
	var mu sync.Mutex
	var ttfb []float64
	var events int64
	var errs int64
	for i := 0; i < concurrency; i++ {
		wgEst.Add(1)
		wg.Add(1)
		go func() {
			defer wg.Done()
			var established atomic.Bool
			signaled := false
			defer func() {
				if !signaled {
					wgEst.Done()
				}
				if !established.Load() {
					atomic.AddInt64(&errs, 1)
				}
			}()
			cc, err := grpc.NewClient(target,
				grpc.WithTransportCredentials(insecure.NewCredentials()),
				// Linger 0: close with RST instead of FIN so repeated
				// 5000-conn bursts don't exhaust client TIME_WAIT ports
				// in this netns (streams are already cancelled by ctx).
				grpc.WithContextDialer(func(ctx context.Context, addr string) (net.Conn, error) {
					var d net.Dialer
					d.Control = func(_, _ string, c syscall.RawConn) error {
						return c.Control(func(fd uintptr) {
							_ = syscall.SetsockoptLinger(int(fd), syscall.SOL_SOCKET, syscall.SO_LINGER, &syscall.Linger{Onoff: 1, Linger: 0})
						})
					}
					return d.DialContext(ctx, "tcp", addr)
				}))
			if err != nil {
				return
			}
			defer cc.Close()
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			watchdog := time.AfterFunc(15*time.Second, func() {
				if !established.Load() {
					cancel()
				}
			})
			defer watchdog.Stop()
			stream, err := eventspb.NewEventStreamClient(cc).Subscribe(ctx, &eventspb.SubscribeRequest{})
			if err != nil {
				return
			}
			first, err := stream.Recv()
			if err != nil {
				return
			}
			firstMs := float64(time.Since(start).Microseconds()) / 1000.0
			mu.Lock()
			ttfb = append(ttfb, firstMs)
			mu.Unlock()
			established.Store(true)
			signaled = true
			wgEst.Done()
			<-barrier
			barrierMs := barrierAtMs.Load() - int64(firstMs)
			timer := time.AfterFunc(duration, cancel)
			defer timer.Stop()
			var ev int64
			if int64(first.Tick)*250 > barrierMs {
				ev++
			}
			for {
				msg, rerr := stream.Recv()
				if rerr != nil {
					break
				}
				if int64(msg.Tick)*250 > barrierMs {
					ev++
				}
			}
			mu.Lock()
			events += ev
			mu.Unlock()
		}()
	}
	go func() {
		wgEst.Wait()
		barrierAtMs.Store(time.Since(start).Milliseconds())
		close(barrier)
	}()
	wg.Wait()
	st := statsFor(ttfb, 0)
	res := sseResult{
		Requests: int64(len(ttfb)),
		Errors:   errs,
		MeanMs:   st.MeanMs,
		P50Ms:    st.P50Ms,
		P95Ms:    st.P95Ms,
		P99Ms:    st.P99Ms,
		Events:   events,
		Conns:    int64(len(ttfb)),
	}
	if duration > 0 {
		res.RPS = float64(events) / duration.Seconds()
	}
	return res
}

func runSsePhase(url string, concurrency int, duration time.Duration) sseResult {
	// Two phases: (A) establish all connections and await the first event
	// (up to 15s — accept-queueing at 5000 simultaneous connects is part of
	// TTFB, not of delivery), (B) count events over `duration` once every
	// established connection is streaming.
	tr := &http.Transport{DialContext: lingerDialer.DialContext,
		MaxIdleConns:        concurrency,
		MaxIdleConnsPerHost: concurrency,
		MaxConnsPerHost:     concurrency,
		DisableCompression:  true,
		ForceAttemptHTTP2:   false,
	}
	client := &http.Client{Transport: tr}
	var wgEst sync.WaitGroup
	barrier := make(chan struct{})
	var barrierAtMs atomic.Int64
	var wg sync.WaitGroup
	var mu sync.Mutex
	var ttfb []float64
	var events int64
	var errs int64
	start := time.Now()
	for i := 0; i < concurrency; i++ {
		wgEst.Add(1)
		wg.Add(1)
		go func() {
			defer wg.Done()
			var established atomic.Bool
			signaled := false
			defer func() {
				if !signaled {
					wgEst.Done()
				}
				if !established.Load() {
					atomic.AddInt64(&errs, 1)
				}
			}()
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			// Watchdog: connections that never got a worker (server-side
			// queue) fail establishment after 15s instead of hanging.
			watchdog := time.AfterFunc(15*time.Second, func() {
				if !established.Load() {
					cancel()
				}
			})
			defer watchdog.Stop()
			req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
			if err != nil {
				return
			}
			resp, err := client.Do(req)
			if err != nil || resp.StatusCode != 200 {
				if resp != nil {
					resp.Body.Close()
				}
				return
			}
			defer resp.Body.Close()
			reader := bufio.NewReader(resp.Body)
			var firstLine string
			var firstMs float64
			for {
				line, rerr := readLineLimited(reader, 1<<20)
				if strings.HasPrefix(line, "data:") {
					firstLine = line
					firstMs = float64(time.Since(start).Microseconds()) / 1000.0
					mu.Lock()
					ttfb = append(ttfb, firstMs)
					mu.Unlock()
					established.Store(true)
					break
				}
				if rerr != nil {
					return
				}
			}
			signaled = true
			wgEst.Done()
			<-barrier
			// Count only events generated after the barrier: tick k is
			// emitted ~250*k ms after connect, which backlog lines from
			// the establishment wait fall below the threshold.
			barrierMs := barrierAtMs.Load() - int64(firstMs)
			timer := time.AfterFunc(duration, func() { resp.Body.Close() })
			defer timer.Stop()
			var ev int64
			if tick := sseTick(firstLine); tick >= 0 && int64(tick)*250 > barrierMs {
				ev++
			}
			for {
				line, rerr := readLineLimited(reader, 1<<20)
				if strings.HasPrefix(line, "data:") {
					if tick := sseTick(line); tick >= 0 && int64(tick)*250 > barrierMs {
						ev++
					}
				}
				if rerr != nil {
					break
				}
			}
			mu.Lock()
			events += ev
			mu.Unlock()
		}()
	}
	go func() {
		wgEst.Wait()
		barrierAtMs.Store(time.Since(start).Milliseconds())
		close(barrier)
	}()
	wg.Wait()
	st := statsFor(ttfb, 0)
	res := sseResult{
		Requests: int64(len(ttfb)),
		Errors:   errs,
		MeanMs:   st.MeanMs,
		P50Ms:    st.P50Ms,
		P95Ms:    st.P95Ms,
		P99Ms:    st.P99Ms,
		Events:   events,
		Conns:    int64(len(ttfb)),
	}
	if duration > 0 {
		res.RPS = float64(events) / duration.Seconds()
	}
	return res
}

type rampStep struct {
	TargetRPS       int     `json:"target_rps"`
	Attempted       int64   `json:"attempted"`
	Requests        int64   `json:"requests"`
	Errors          int64   `json:"errors"`
	SLAMisses       int64   `json:"sla_misses"`
	AvailabilityPct float64 `json:"availability_pct"`
	RPS             float64 `json:"rps"`
	P50Ms           float64 `json:"p50_ms"`
	P95Ms           float64 `json:"p95_ms"`
	P99Ms           float64 `json:"p99_ms"`
	Clean           bool    `json:"clean"`
}

type rampResult struct {
	Mode          string     `json:"mode"`
	SLAMs         float64    `json:"sla_ms"`
	Steps         []rampStep `json:"steps"`
	MaxCleanRPS   int        `json:"max_clean_rps"`
	BreakingRPS   int        `json:"breaking_rps"`
	BreakErrorPct float64    `json:"break_error_pct"`
}

func parseSteps(raw string) []int {
	var out []int
	for _, p := range strings.Split(raw, ",") {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		var v int
		if _, err := fmt.Sscanf(p, "%d", &v); err == nil && v > 0 {
			out = append(out, v)
		}
	}
	sort.Ints(out)
	return out
}

func runRamp(url, method string, body []byte, contentType, auth string, steps []int, dur, sla time.Duration, workers int) rampResult {
	res := rampResult{Mode: "ramp", SLAMs: float64(sla.Milliseconds())}
	if workers < 1 {
		workers = 512
	}
	tr := &http.Transport{DialContext: lingerDialer.DialContext,
		MaxIdleConns:        workers * 2,
		MaxIdleConnsPerHost: workers * 2,
		MaxConnsPerHost:     workers * 2,
		DisableCompression:  true,
		ForceAttemptHTTP2:   false,
	}
	client := &http.Client{Transport: tr, Timeout: sla + 150*time.Millisecond}
	defer tr.CloseIdleConnections()

	for _, target := range steps {
		total := int(float64(target) * dur.Seconds())
		if total < 1 {
			total = 1
		}
		stepStart := time.Now()
		var next, attempted, errors, slaMiss atomic.Int64
		lats := make([][]float64, workers)
		var wg sync.WaitGroup
		interval := dur / time.Duration(total)

		for w := 0; w < workers; w++ {
			wg.Add(1)
			go func(w int) {
				defer wg.Done()
				local := make([]float64, 0, 256)
				for {
					i := next.Add(1) - 1
					if i >= int64(total) {
						break
					}
					attempted.Add(1)
					scheduled := stepStart.Add(time.Duration(i) * interval)
					if d := time.Until(scheduled); d > 0 {
						time.Sleep(d)
					}
					var reader io.Reader
					if len(body) > 0 {
						reader = bytes.NewReader(body)
					}
					req, err := http.NewRequest(method, url, reader)
					if err != nil {
						errors.Add(1)
						local = append(local, float64(time.Since(scheduled).Nanoseconds())/1e6)
						continue
					}
					if len(body) > 0 && contentType != "" {
						req.Header.Set("Content-Type", contentType)
					}
					if auth != "" {
						req.Header.Set("Authorization", auth)
					}
					resp, err := client.Do(req)
					if err != nil {
						errors.Add(1)
						local = append(local, float64(time.Since(scheduled).Nanoseconds())/1e6)
						continue
					}
					_, copyErr := io.Copy(io.Discard, resp.Body)
					resp.Body.Close()
					elapsed := time.Since(scheduled)
					if copyErr != nil || resp.StatusCode != 200 {
						errors.Add(1)
						local = append(local, float64(elapsed.Nanoseconds())/1e6)
						continue
					}
					local = append(local, float64(elapsed.Nanoseconds())/1e6)
					if elapsed > sla {
						slaMiss.Add(1)
					}
				}
				lats[w] = local
			}(w)
		}
		wg.Wait()

		elapsedSec := time.Since(stepStart).Seconds()
		all := make([]float64, 0, total)
		for _, l := range lats {
			all = append(all, l...)
		}
		sort.Float64s(all)
		errs := errors.Load()
		sm := slaMiss.Load()
		att := attempted.Load()
		step := rampStep{
			TargetRPS: target,
			Attempted: att,
			Requests:  int64(len(all)),
			Errors:    errs,
			SLAMisses: sm,
			P50Ms:     percentile(all, 50),
			P95Ms:     percentile(all, 95),
			P99Ms:     percentile(all, 99),
		}
		if elapsedSec > 0 {
			step.RPS = float64(len(all)) / elapsedSec
		}
		if att > 0 {
			fail := float64(errs+sm) / float64(att)
			step.AvailabilityPct = (1 - fail) * 100
			step.Clean = errs == 0 && sm == 0 && len(all) > 0 && step.P99Ms < 50.0
			res.Steps = append(res.Steps, step)
			if step.Clean && target > res.MaxCleanRPS {
				res.MaxCleanRPS = target
			}
			if fail > 0.01 && res.BreakingRPS == 0 {
				res.BreakingRPS = target
				res.BreakErrorPct = fail * 100
				break
			}
		} else {
			res.Steps = append(res.Steps, step)
		}
	}
	return res
}

func hmacSHA256(key []byte, data string) []byte {
	m := hmac.New(sha256.New, key)
	_, _ = m.Write([]byte(data))
	return m.Sum(nil)
}

func s3PutBucket(endpoint, bucket, access, secret, region string) (int, error) {
	u, err := url.Parse(endpoint)
	if err != nil {
		return 0, err
	}
	host := u.Host
	path := "/" + bucket
	now := time.Now().UTC()
	amzDate := now.Format("20060102T150405Z")
	date := now.Format("20060102")
	payloadHash := sha256.Sum256(nil)
	payloadHex := hex.EncodeToString(payloadHash[:])
	canonical := "PUT\n" + path + "\n\nhost:" + host + "\nx-amz-content-sha256:" + payloadHex +
		"\nx-amz-date:" + amzDate + "\n\nhost;x-amz-content-sha256;x-amz-date\n" + payloadHex
	canonHash := sha256.Sum256([]byte(canonical))
	scope := date + "/" + region + "/s3/aws4_request"
	sts := "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" + hex.EncodeToString(canonHash[:])
	kDate := hmacSHA256([]byte("AWS4"+secret), date)
	kRegion := hmacSHA256(kDate, region)
	kService := hmacSHA256(kRegion, "s3")
	kSigning := hmacSHA256(kService, "aws4_request")
	sig := hex.EncodeToString(hmacSHA256(kSigning, sts))
	auth := "AWS4-HMAC-SHA256 Credential=" + access + "/" + scope +
		", SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=" + sig
	req, err := http.NewRequest("PUT", endpoint+path, nil)
	if err != nil {
		return 0, err
	}
	req.Host = host
	req.Header.Set("x-amz-content-sha256", payloadHex)
	req.Header.Set("x-amz-date", amzDate)
	req.Header.Set("Authorization", auth)
	client := &http.Client{Transport: &http.Transport{DialContext: lingerDialer.DialContext}, Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, resp.Body)
	return resp.StatusCode, nil
}

func s3PutObject(endpoint, bucket, key, access, secret, region string, body []byte) (int, error) {
	u, err := url.Parse(endpoint)
	if err != nil {
		return 0, err
	}
	host := u.Host
	path := "/" + bucket + "/" + key
	now := time.Now().UTC()
	amzDate := now.Format("20060102T150405Z")
	date := now.Format("20060102")
	payloadHash := sha256.Sum256(body)
	payloadHex := hex.EncodeToString(payloadHash[:])
	canonical := "PUT\n" + path + "\n\nhost:" + host + "\nx-amz-content-sha256:" + payloadHex +
		"\nx-amz-date:" + amzDate + "\n\nhost;x-amz-content-sha256;x-amz-date\n" + payloadHex
	canonHash := sha256.Sum256([]byte(canonical))
	scope := date + "/" + region + "/s3/aws4_request"
	sts := "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" + hex.EncodeToString(canonHash[:])
	kDate := hmacSHA256([]byte("AWS4"+secret), date)
	kRegion := hmacSHA256(kDate, region)
	kService := hmacSHA256(kRegion, "s3")
	kSigning := hmacSHA256(kService, "aws4_request")
	sig := hex.EncodeToString(hmacSHA256(kSigning, sts))
	auth := "AWS4-HMAC-SHA256 Credential=" + access + "/" + scope +
		", SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=" + sig
	req, err := http.NewRequest("PUT", endpoint+path, bytes.NewReader(body))
	if err != nil {
		return 0, err
	}
	req.Host = host
	req.Header.Set("x-amz-content-sha256", payloadHex)
	req.Header.Set("x-amz-date", amzDate)
	req.Header.Set("Authorization", auth)
	client := &http.Client{Transport: &http.Transport{DialContext: lingerDialer.DialContext}, Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, resp.Body)
	return resp.StatusCode, nil
}

func main() {
	url := flag.String("url", "", "target url")
	method := flag.String("method", "GET", "http method")
	bodyStr := flag.String("body", "", "request body (string)")
	bodyFile := flag.String("body-file", "", "read request body from file")
	contentType := flag.String("content-type", "", "request Content-Type")
	auth := flag.String("auth", "", "Authorization header value")
	c := flag.Int("c", 64, "concurrency")
	d := flag.Duration("d", 2*time.Second, "measurement duration")
	warmup := flag.Duration("warmup", 1*time.Second, "warmup duration")
	mix := flag.Bool("mix", false, "mixed workload: 70% DB read, 15% cache read, 10% DB write, 5% QR")
	tx := flag.Bool("tx", false, "transactional transfer workload: BEGIN/FOR UPDATE/UPDATE/COMMIT")
	authFlow := flag.Bool("auth-flow", false, "JWT flow: GET /auth/token then verify via GET /auth")
	rangeFlag := flag.Bool("range", false, "range scan: zipfian start + uniform len 1..100 GET /range, 5% POST /links inserts")
	floorFlag := flag.Bool("floor", false, "latency floor: paced fixed-rate GET to -url at -floor-rps")
	floorRPS := flag.Int("floor-rps", 1000, "offered rate for -floor")
	sse := flag.Bool("sse", false, "SSE: hold c connections to -url, count events, measure time-to-first-event")
	wsFlag := flag.Bool("ws", false, "WebSocket: hold c ws connections to -url, count messages, measure time-to-first-message")
	wsBroadcastFlag := flag.Bool("ws-broadcast", false, "WebSocket broadcast: c connections, barrier, each sends one message, count time until all received")
	grpcFlag := flag.Bool("grpc", false, "gRPC server-streaming: hold c streams to -url (host:port), count TickEvents, measure time-to-first-event")
	grpcUnaryFlag := flag.Bool("grpc-unary", false, "gRPC unary: closed-loop Unary calls to -url (host:port), verify result=id*31+n, measure per-call latency")
	grpcClientStreamFlag := flag.Bool("grpc-client-stream", false, "gRPC client-streaming: closed-loop Upload calls (10 chunks n=1..10), verify count=10 sum=55, measure per-call latency")
	ramp := flag.Bool("ramp", false, "step-load ramp: fixed RPS steps until 1% errors/SLA misses")
	rampSteps := flag.String("ramp-steps", "1000,2000,4000,8000,12000,16000,20000,25000,30000,35000,40000,45000,50000,55000,60000,65000,70000,75000,80000,85000,90000,95000,100000,110000,120000", "comma-separated target RPS steps")
	rampDur := flag.Duration("ramp-dur", time.Second, "duration of each ramp step")
	sla := flag.Duration("sla", 100*time.Millisecond, "SLA latency threshold")
	rampWorkers := flag.Int("ramp-workers", 512, "ramp worker goroutines")
	mkbucket := flag.Bool("mkbucket", false, "create S3 bucket via SigV4 PUT")
	s3Endpoint := flag.String("s3-endpoint", "http://bench-s3:9000", "S3 endpoint")
	s3Bucket := flag.String("s3-bucket", "bench", "S3 bucket")
	s3Access := flag.String("s3-access", "minioadmin", "S3 access key")
	s3Secret := flag.String("s3-secret", "minioadmin", "S3 secret key")
	s3Region := flag.String("s3-region", "us-east-1", "S3 region")
	expectBytes := flag.Int("expect-bytes", 0, "require exact response body length")
	minBytes := flag.Int("min-bytes", 0, "require response body at least this length")
	keys := flag.Int("keys", 0, "cycle the -url format string through 1..N keys")
	hotEvery := flag.Int("hot-every", 0, "route every Nth request to key 1 (hot key)")
	acceptEncoding := flag.String("accept-encoding", "", "Accept-Encoding header value to send")
	expectEncoding := flag.String("expect-encoding", "", "require this Content-Encoding response header")
	flag.Parse()
	if *mkbucket {
		status, err := s3PutBucket(*s3Endpoint, *s3Bucket, *s3Access, *s3Secret, *s3Region)
		if err != nil || (status != 200 && status != 409) {
			fmt.Printf("{\"ok\":false,\"status\":%d,\"error\":%q}\n", status, fmt.Sprint(err))
			os.Exit(1)
		}
		fixture := make([]byte, 256*1024)
		for i := range fixture {
			fixture[i] = byte((i*31 + 7) & 0xFF)
		}
		ostatus, oerr := s3PutObject(*s3Endpoint, *s3Bucket, "media-fixture.bin", *s3Access, *s3Secret, *s3Region, fixture)
		if oerr != nil || (ostatus != 200 && ostatus != 201) {
			fmt.Printf("{\"ok\":false,\"status\":%d,\"error\":%q}\n", ostatus, fmt.Sprint(oerr))
			os.Exit(1)
		}
		fmt.Printf("{\"ok\":true,\"status\":%d}\n", status)
		return
	}
	if *url == "" {
		fmt.Println(`{"error":"missing -url"}`)
		os.Exit(1)
	}
	if *authFlow {
		if *warmup > 0 {
			_, _, _ = runAuthFlowPhase(*url, *c, *warmup)
		}
		latencies, errs, elapsed := runAuthFlowPhase(*url, *c, *d)
		emitResult(latencies, errs, elapsed)
		return
	}
	if *floorFlag {
		if *warmup > 0 {
			_, _, _ = runFloorPhase(*url, *c, *floorRPS, *warmup)
		}
		latencies, errs, elapsed := runFloorPhase(*url, *c, *floorRPS, *d)
		emitResult(latencies, errs, elapsed)
		return
	}
	if *rangeFlag {
		if *warmup > 0 {
			_, _, _ = runRangePhase(*url, *c, *warmup)
		}
		latencies, errs, elapsed := runRangePhase(*url, *c, *d)
		emitResult(latencies, errs, elapsed)
		return
	}
	if *tx {
		if *warmup > 0 {
			_ = runTxPhase(*url, *c, *warmup)
		}
		res := runTxPhase(*url, *c, *d)
		out, _ := json.Marshal(res)
		fmt.Println(string(out))
		return
	}
	if *mix {
		if *warmup > 0 {
			_ = runMixedPhase(*url, *c, *warmup)
		}
		res := runMixedPhase(*url, *c, *d)
		out, _ := json.Marshal(res)
		fmt.Println(string(out))
		return
	}
	if *sse {
		if *warmup > 0 {
			_ = runSsePhase(*url, *c, *warmup)
		}
		res := runSsePhase(*url, *c, *d)
		out, _ := json.Marshal(res)
		fmt.Println(string(out))
		return
	}
	if *wsBroadcastFlag {
		if *warmup > 0 {
			_, _, _ = runWsBroadcastPhase(*url, *c, *warmup)
		}
		latencies, errs, elapsed := runWsBroadcastPhase(*url, *c, *d)
		emitResult(latencies, errs, elapsed)
		return
	}
	if *wsFlag {
		if *warmup > 0 {
			_ = runWsPhase(*url, *c, *warmup)
		}
		res := runWsPhase(*url, *c, *d)
		out, _ := json.Marshal(res)
		fmt.Println(string(out))
		return
	}
	if *grpcClientStreamFlag {
		if *warmup > 0 {
			_, _, _ = runGrpcClientStreamPhase(*url, *c, *warmup)
		}
		latencies, errs, elapsed := runGrpcClientStreamPhase(*url, *c, *d)
		emitResult(latencies, errs, elapsed)
		return
	}
	if *grpcUnaryFlag {
		if *warmup > 0 {
			_, _, _ = runGrpcUnaryPhase(*url, *c, *warmup)
		}
		latencies, errors, elapsed := runGrpcUnaryPhase(*url, *c, *d)
		sort.Float64s(latencies)
		var sum float64
		for _, v := range latencies {
			sum += v
		}
		res := result{Requests: int64(len(latencies)), Errors: errors, P50Ms: percentile(latencies, 50), P95Ms: percentile(latencies, 95), P99Ms: percentile(latencies, 99)}
		if elapsed > 0 {
			res.RPS = float64(len(latencies)) / elapsed
		}
		if len(latencies) > 0 {
			res.MeanMs = sum / float64(len(latencies))
		}
		out, _ := json.Marshal(res)
		fmt.Println(string(out))
		return
	}
	if *grpcFlag {
		if *warmup > 0 {
			_ = runGrpcPhase(*url, *c, *warmup)
		}
		res := runGrpcPhase(*url, *c, *d)
		out, _ := json.Marshal(res)
		fmt.Println(string(out))
		return
	}
	var body []byte
	if *bodyFile != "" {
		b, err := os.ReadFile(*bodyFile)
		if err != nil {
			fmt.Printf("{\"error\":%q}\n", err.Error())
			os.Exit(1)
		}
		body = b
	} else if *bodyStr != "" {
		body = []byte(*bodyStr)
	}
	if len(body) > 0 && *contentType == "" {
		*contentType = "application/json"
	}
	if *ramp {
		res := runRamp(*url, *method, body, *contentType, *auth, parseSteps(*rampSteps), *rampDur, *sla, *rampWorkers)
		out, _ := json.Marshal(res)
		fmt.Println(string(out))
		return
	}
	if *warmup > 0 {
		_, _, _ = runPhase(*url, *method, body, *contentType, *auth, *c, *warmup, *expectBytes, *minBytes, *keys, *hotEvery, *acceptEncoding, *expectEncoding)
	}
	latencies, errors, elapsed := runPhase(*url, *method, body, *contentType, *auth, *c, *d, *expectBytes, *minBytes, *keys, *hotEvery, *acceptEncoding, *expectEncoding)
	sort.Float64s(latencies)
	var sum float64
	for _, v := range latencies {
		sum += v
	}
	res := result{Requests: int64(len(latencies)), Errors: errors, P50Ms: percentile(latencies, 50), P95Ms: percentile(latencies, 95), P99Ms: percentile(latencies, 99)}
	if elapsed > 0 {
		res.RPS = float64(len(latencies)) / elapsed
	}
	if len(latencies) > 0 {
		res.MeanMs = sum / float64(len(latencies))
	}
	out, _ := json.Marshal(res)
	fmt.Println(string(out))
}
