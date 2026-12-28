package main

import (
	"bytes"
	"compress/gzip"
	"io"

	"github.com/andybalholm/brotli"
)

const (
	gzipBytes   = 65536
	gzipIters   = 200
	brotliIters = 200
	gzipPattern = "the quick brown fox jumps over the lazy dog 0123456789\n"
)

func gzipBench(input []byte) (int, int, []byte) {
	acc := 0
	size := 0
	var lastOut []byte
	for i := 0; i < gzipIters; i++ {
		var buf bytes.Buffer
		w, err := gzip.NewWriterLevel(&buf, 6)
		if err != nil {
			panic(err)
		}
		if _, err := w.Write(input); err != nil {
			panic(err)
		}
		if err := w.Close(); err != nil {
			panic(err)
		}
		size = buf.Len()
		r, err := gzip.NewReader(&buf)
		if err != nil {
			panic(err)
		}
		out, err := io.ReadAll(r)
		if err != nil {
			panic(err)
		}
		_ = r.Close()
		acc += len(out)
		lastOut = out
	}
	return acc, size, lastOut
}

func brotliBench(input []byte) (int, int, []byte) {
	acc := 0
	size := 0
	var lastOut []byte
	for i := 0; i < brotliIters; i++ {
		var buf bytes.Buffer
		w := brotli.NewWriterOptions(&buf, brotli.WriterOptions{Quality: 4, LGWin: 22})
		if _, err := w.Write(input); err != nil {
			panic(err)
		}
		if err := w.Close(); err != nil {
			panic(err)
		}
		comp := buf.Bytes()
		out, err := io.ReadAll(brotli.NewReader(bytes.NewReader(comp)))
		if err != nil {
			panic(err)
		}
		acc += len(out)
		size = len(comp)
		lastOut = out
	}
	return acc, size, lastOut
}
