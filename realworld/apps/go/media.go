package main

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
)

const (
	uploadSlots = 64
	streamChunk = 64 * 1024
	streamParts = 16
)

type uploadResp struct {
	OK    bool `json:"ok"`
	Files int  `json:"files"`
	Bytes int  `json:"bytes"`
}

func openUploadFiles(dir string) [uploadSlots][2]*os.File {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		log.Fatal(err)
	}
	var files [uploadSlots][2]*os.File
	for slot := 0; slot < uploadSlots; slot++ {
		for k := 0; k < 2; k++ {
			f, err := os.OpenFile(filepath.Join(dir, fmt.Sprintf("%d-file%d.bin", slot, k+1)), os.O_CREATE|os.O_RDWR, 0o644)
			if err != nil {
				log.Fatal(err)
			}
			files[slot][k] = f
		}
	}
	return files
}

func makeStreamChunk() []byte {
	chunk := make([]byte, streamChunk)
	for i := range chunk {
		chunk[i] = byte(i*31 + 7)
	}
	return chunk
}

func mustS3(client *http.Client) (*s3.Client, string) {
	endpoint := envOr("S3_ENDPOINT", "http://bench-s3:9000")
	bucket := envOr("S3_BUCKET", "bench")
	access := envOr("S3_ACCESS_KEY", "minioadmin")
	secret := envOr("S3_SECRET_KEY", "minioadmin")
	region := envOr("S3_REGION", "us-east-1")
	s3Client := s3.NewFromConfig(aws.Config{
		Region:      region,
		Credentials: credentials.NewStaticCredentialsProvider(access, secret, ""),
		HTTPClient:  client,
	}, func(o *s3.Options) {
		o.BaseEndpoint = aws.String(endpoint)
		o.UsePathStyle = true
	})
	return s3Client, bucket
}

func (a *app) upload(w http.ResponseWriter, r *http.Request) {
	mr, err := r.MultipartReader()
	if err != nil {
		writeRaw(w, http.StatusBadRequest, `{"error":"bad request"}`)
		return
	}
	slot := (a.uploadCounter.Add(1) - 1) % uploadSlots
	fileIndex := 0
	totalBytes := 0
	for {
		part, err := mr.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			writeRaw(w, http.StatusBadRequest, `{"error":"bad request"}`)
			return
		}
		if part.FileName() != "" {
			data, err := io.ReadAll(part)
			_ = part.Close()
			if err != nil {
				writeRaw(w, http.StatusInternalServerError, `{"error":"io error"}`)
				return
			}
			if fileIndex < 2 {
				if _, err := a.uploadFiles[slot][fileIndex].WriteAt(data, 0); err != nil {
					writeRaw(w, http.StatusInternalServerError, `{"error":"io error"}`)
					return
				}
			}
			fileIndex++
			totalBytes += len(data)
		} else {
			_ = part.Close()
		}
	}
	if fileIndex == 0 {
		writeRaw(w, http.StatusBadRequest, `{"error":"bad request"}`)
		return
	}
	writeJSON(w, http.StatusOK, uploadResp{OK: true, Files: fileIndex, Bytes: totalBytes})
}

func (a *app) createMedia(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(io.LimitReader(r.Body, 4<<20))
	if err != nil {
		writeRaw(w, http.StatusBadRequest, `{"error":"bad request"}`)
		return
	}
	key := fmt.Sprintf("media-%d-%d.bin", os.Getpid(), a.mediaCounter.Add(1))
	if _, err := a.s3Client.PutObject(a.ctx, &s3.PutObjectInput{
		Bucket: &a.s3Bucket,
		Key:    &key,
		Body:   bytes.NewReader(body),
	}); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"s3 error"}`)
		return
	}
	if _, err := a.pool.Exec(a.ctx, "INSERT INTO media(object_key, bytes) VALUES ($1, $2)", key, len(body)); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	writeJSON(w, http.StatusOK, struct {
		OK    bool `json:"ok"`
		Bytes int  `json:"bytes"`
	}{true, len(body)})
}

func (a *app) readMedia(w http.ResponseWriter, r *http.Request) {
	out, err := a.s3Client.GetObject(a.ctx, &s3.GetObjectInput{
		Bucket: &a.s3Bucket,
		Key:    aws.String("media-fixture.bin"),
	})
	if err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"s3 error"}`)
		return
	}
	defer out.Body.Close()
	data, err := io.ReadAll(out.Body)
	if err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"s3 error"}`)
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (a *app) stream(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Length", strconv.Itoa(streamChunk*streamParts))
	w.WriteHeader(http.StatusOK)
	for i := 0; i < streamParts; i++ {
		if _, err := w.Write(a.streamChunk); err != nil {
			return
		}
	}
}
