package main

import (
	"bufio"
	"encoding/base64"
	"fmt"
	"math"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	json "github.com/goccy/go-json"
	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/vmihailenco/msgpack/v5"
)

const (
	jsonIters    = 100_000
	regexIters   = 100_000
	msgpackIters = 200_000
	base64Bytes  = 65536
	base64Iters  = 200
	htmlBytes    = 65536
	htmlIters    = 1000
	urlIters     = 2000
)

var regexInputs = []string{
	"alice@example.com",
	"bob.smith+tag@sub.example.co.uk",
	"not-an-email",
	"user@localhost",
	"USER@EXAMPLE.COM",
	"a@b.cd",
	"a@b.c",
	"first.last@domain.io",
	"first..last@domain.io",
	"user@domain..com",
	"user@-domain.com",
	"test_123@example.org",
	"test@sub-domain.example.com",
	" space@example.com",
	"user@example.com ",
	"plainaddress",
}

type benchMeta struct {
	Region string   `json:"region" msgpack:"region"`
	Level  int      `json:"level" msgpack:"level"`
	Notes  []string `json:"notes" msgpack:"notes"`
}

type benchPayload struct {
	ID     int       `json:"id" msgpack:"id"`
	Name   string    `json:"name" msgpack:"name"`
	Active bool      `json:"active" msgpack:"active"`
	Score  float64   `json:"score" msgpack:"score"`
	Tags   []string  `json:"tags" msgpack:"tags"`
	Meta   benchMeta `json:"meta" msgpack:"meta"`
	Values []int     `json:"values" msgpack:"values"`
}

const (
	payload     = `{"id":12345,"name":"benchmark-user","active":true,"score":98.5,"tags":["alpha","beta","gamma"],"meta":{"region":"eu-west-1","level":7,"notes":["one","two","three"]},"values":[1,2,3,4,5,6,7,8,9,10]}`
	regexString = `^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$`
)

func regexBench() int {
	re := regexp.MustCompile(regexString)
	start := time.Now()
	matches := 0
	for i := 0; i < regexIters; i++ {
		for _, s := range regexInputs {
			if re.MatchString(s) {
				matches++
			}
		}
	}
	report("regex", start, matches)
	return matches
}

func jsonBench() int64 {
	var acc int64
	for i := 0; i < jsonIters; i++ {
		var v map[string]any
		if err := json.Unmarshal([]byte(payload), &v); err != nil {
			panic(err)
		}
		b, err := json.Marshal(v)
		if err != nil {
			panic(err)
		}
		level := int64(v["meta"].(map[string]any)["level"].(float64))
		acc += int64(len(b)) + level
	}
	return acc
}

func msgpackBench() int64 {
	sample := benchPayload{
		ID: 12345, Name: "benchmark-user", Active: true, Score: 98.5,
		Tags:   []string{"alpha", "beta", "gamma"},
		Meta:   benchMeta{Region: "eu-west-1", Level: 7, Notes: []string{"one", "two", "three"}},
		Values: []int{1, 2, 3, 4, 5, 6, 7, 8, 9, 10},
	}
	seed, err := msgpack.Marshal(sample)
	if err != nil {
		panic(err)
	}
	var acc int64
	for i := 0; i < msgpackIters; i++ {
		var v benchPayload
		if err := msgpack.Unmarshal(seed, &v); err != nil {
			panic(err)
		}
		b, err := msgpack.Marshal(v)
		if err != nil {
			panic(err)
		}
		valuesSum := 0
		for _, x := range v.Values {
			valuesSum += x
		}
		acc += int64(len(b)) + int64(v.ID) + int64(v.Meta.Level) + int64(valuesSum)
	}
	return acc
}

func ndjsonBench(path string) string {
	f, err := os.Open(path)
	if err != nil {
		panic(err)
	}
	defer f.Close()
	scanner := bufio.NewScanner(f)
	scanner.Buffer(make([]byte, 64*1024), 1024*1024)
	var matched, idSum, latSum uint64
	start := time.Now()
	for scanner.Scan() {
		var ev map[string]any
		if err := json.Unmarshal(scanner.Bytes(), &ev); err != nil {
			panic(err)
		}
		if ev["ok"].(bool) && ev["status"].(float64) < 500 {
			matched++
			idSum += uint64(ev["id"].(float64))
			latSum += uint64(math.Round(ev["latency_ms"].(float64) * 100))
		}
	}
	if err := scanner.Err(); err != nil {
		panic(err)
	}
	cs := fmt.Sprintf("%d:%d:%d", matched, idSum, latSum)
	report("ndjson", start, cs)
	return cs
}

var htmlPattern = [32]byte{97, 98, 60, 38, 62, 34, 39, 32, 10, 208, 159, 209, 128, 208, 184, 208, 178, 208, 181, 209, 130, 240, 159, 154, 128, 32, 32, 32, 32, 32, 32, 32}

func base64Bench() uint64 {
	buf := make([]byte, base64Bytes)
	for i := range buf {
		buf[i] = byte(i*31 + 7)
	}
	start := time.Now()
	var acc uint64
	for i := 0; i < base64Iters; i++ {
		enc := base64.StdEncoding.EncodeToString(buf)
		dec, err := base64.StdEncoding.DecodeString(enc)
		if err != nil || len(dec) != len(buf) || dec[0] != buf[0] || dec[len(buf)-1] != buf[len(buf)-1] {
			panic("base64 failed")
		}
		acc += uint64(len(enc)) + uint64(enc[0]) + uint64(enc[len(enc)-1]) + uint64(dec[0]) + uint64(dec[len(dec)-1])
	}
	report("base64", start, acc)
	return acc
}

func htmlBench() uint32 {
	input := make([]byte, 0, htmlBytes)
	for len(input) < htmlBytes {
		input = append(input, htmlPattern[:]...)
	}
	out := make([]byte, 0, htmlBytes*2)
	start := time.Now()
	for i := 0; i < htmlIters; i++ {
		if !utf8.Valid(input) {
			panic("utf8 failed")
		}
		out = out[:0]
		for _, b := range input {
			switch b {
			case '&':
				out = append(out, "&amp;"...)
			case '<':
				out = append(out, "&lt;"...)
			case '>':
				out = append(out, "&gt;"...)
			case '"':
				out = append(out, "&quot;"...)
			case '\'':
				out = append(out, "&#39;"...)
			default:
				out = append(out, b)
			}
		}
	}
	checksum := fnv1a(out, 1)
	report("html", start, checksum)
	return checksum
}

var urlTargets = []string{
	"https://api.example.com:8443/api/v1/links/code-0001?page=2&limit=50&sort=clicks&filter=active",
	"https://api.example.com:8443/api/v1/search?q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
	"https://api.example.com:8443/api/v1/items/42?user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Fa%3D1",
	"https://api.example.com:8443/api/v1/report?from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
	"https://api.example.com:8443/api/v1/form?name=John+Doe&city=Saint+Petersburg&note=hello%20world&tags=alpha&flag=b",
	"https://api.example.com:8443/api/v1/notes?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82+%D0%BC%D0%B8%D1%80&pair=%F0%9F%9A%80%2B1",
	"https://api.example.com:8443/api/v1/encode?q=%E2%82%AC100&callback=cb_42&mode=fast",
	"https://api.example.com:8443/api/v1/list?ids=1%2C2%2C3%2C4%2C5&offset=100&limit=25&fields=id%2Cname%2Cscore",
}

var formBodies = []string{
	"page=2&limit=50&sort=clicks&filter=active",
	"q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
	"user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Ffoo%3Dbar",
	"from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
}

func urlBench() uint64 {
	start := time.Now()
	var acc uint64
	for it := 0; it < urlIters; it++ {
		for _, target := range urlTargets {
			u, err := url.Parse(target)
			if err != nil {
				panic("url parse failed")
			}
			port, _ := strconv.Atoi(u.Port())
			acc += uint64(len(u.Scheme) + len(u.Hostname()) + port + len(u.Path))
			for k, vals := range u.Query() {
				for _, v := range vals {
					acc += uint64(len(k) + len(v))
				}
			}
		}
		for _, form := range formBodies {
			vals, err := url.ParseQuery(form)
			if err != nil {
				panic("url query failed")
			}
			for k, vs := range vals {
				for _, v := range vs {
					acc += uint64(len(k) + len(v))
				}
			}
		}
	}
	report("url", start, acc)
	return acc
}

// datetime: format 10000 epochs to ISO8601 UTC and parse back; checksum = sum of epochs.
func datetimeBench() int64 {
	var acc int64
	for i := 0; i < 10000; i++ {
		epoch := int64(1700000000 + i*10007)
		s := time.Unix(epoch, 0).UTC().Format(time.RFC3339)
		t, err := time.Parse(time.RFC3339, s)
		if err != nil {
			panic(err)
		}
		acc += t.Unix()
	}
	return acc
}

const jsonSchemaDoc = `{"type":"object","required":["id","name","score","tags","child"],"properties":{"id":{"type":"integer","minimum":0},"name":{"type":"string","pattern":"^[a-z][a-z0-9_-]*$"},"score":{"type":"number","minimum":0,"maximum":100},"tags":{"type":"array","items":{"type":"string"},"minItems":1},"child":{"type":"object","required":["flag"],"properties":{"flag":{"type":"boolean"}}},"note":{"type":"string"}},"additionalProperties":false}`

// jsonschema: validate 2000 generated docs (every 5th valid) against a fixed
// schema; checksum = valid count.
func jsonschemaBench() int {
	c := jsonschema.NewCompiler()
	schemaDoc, err := jsonschema.UnmarshalJSON(strings.NewReader(jsonSchemaDoc))
	if err != nil {
		panic(err)
	}
	if err := c.AddResource("schema.json", schemaDoc); err != nil {
		panic(err)
	}
	sch, err := c.Compile("schema.json")
	if err != nil {
		panic(err)
	}
	valid := 0
	for i := 0; i < 2000; i++ {
		name := fmt.Sprintf("user-%d", i)
		score := float64(i % 101)
		tags := fmt.Sprintf(`["t%d"]`, i%7)
		child := fmt.Sprintf(`{"flag":%v}`, i%2 == 0)
		switch i % 5 {
		case 1:
			score = 150
		case 2:
			name = "BAD NAME"
		case 3:
			tags = "null"
		case 4:
			child = `{"flag":"yes"}`
		}
		doc := fmt.Sprintf(`{"id":%d,"name":%q,"score":%v,"tags":%s,"child":%s}`, i, name, score, tags, child)
		if i%5 == 3 {
			doc = fmt.Sprintf(`{"id":%d,"name":%q,"score":%v,"child":%s}`, i, name, score, child)
		}
		var v any
		if err := json.Unmarshal([]byte(doc), &v); err != nil {
			panic(err)
		}
		if err := sch.Validate(v); err == nil {
			valid++
		}
	}
	return valid
}
