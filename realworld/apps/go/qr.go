package main

// QR Code v2-M (25x25, mask 0) encoded as a 1-bit grayscale PNG.
// The implementation is self-contained so every benchmark uses its own
// encoder rather than a shared library.

import (
	"bytes"
	"compress/zlib"
	"hash/crc32"
	"net/http"
	"strconv"
	"sync"
)

const (
	qrPx       = 396 // 33 modules * 12 px
	qrRowBytes = (qrPx + 7) / 8
	qrStride   = 1 + qrRowBytes
	qrPayload  = "https://example.com/bench"
)

var (
	qrTagIDAT = []byte("IDAT")
	qrIEND    = []byte{0, 0, 0, 0, 'I', 'E', 'N', 'D', 0xae, 0x42, 0x60, 0x82}
	qrIHDR    = makeQrIHDR()
)

func makeQrIHDR() []byte {
	data := []byte{0, 0, 1, 0x8c, 0, 0, 1, 0x8c, 1, 0, 0, 0, 0}
	chunk := make([]byte, 0, 25)
	var b [4]byte
	putBE32(b[:], uint32(len(data)))
	chunk = append(chunk, b[:]...)
	chunk = append(chunk, 'I', 'H', 'D', 'R')
	chunk = append(chunk, data...)
	putBE32(b[:], crc32.ChecksumIEEE(chunk[4:]))
	chunk = append(chunk, b[:]...)
	return chunk
}

func putBE32(b []byte, v uint32) {
	b[0] = byte(v >> 24)
	b[1] = byte(v >> 16)
	b[2] = byte(v >> 8)
	b[3] = byte(v)
}

func qrGfMul(x, y byte) byte {
	z := 0
	for i := 7; i >= 0; i-- {
		z = (z << 1) ^ ((z >> 7) * 0x11d)
		if y&(1<<uint(i)) != 0 {
			z ^= int(x)
		}
	}
	return byte(z)
}

func qrDivisor() [16]byte {
	var res [16]byte
	res[15] = 1
	root := byte(1)
	for i := 0; i < 16; i++ {
		for j := 0; j < 16; j++ {
			res[j] = qrGfMul(res[j], root)
			if j+1 < 16 {
				res[j] ^= res[j+1]
			}
		}
		root = qrGfMul(root, 2)
	}
	return res
}

func qrRemainder(data []byte, divisor [16]byte) [16]byte {
	var res [16]byte
	for _, b := range data {
		factor := b ^ res[0]
		for i := 0; i < 15; i++ {
			res[i] = res[i+1]
		}
		res[15] = 0
		for i := 0; i < 16; i++ {
			res[i] ^= qrGfMul(divisor[i], factor)
		}
	}
	return res
}

func qrCodewords(payload []byte) [44]byte {
	var bits [224]byte
	blen := 0
	appendBits := func(v, n int) {
		for k := n - 1; k >= 0; k-- {
			bits[blen] = byte((v >> uint(k)) & 1)
			blen++
		}
	}
	appendBits(0x4, 4)
	appendBits(len(payload), 8)
	for _, b := range payload {
		appendBits(int(b), 8)
	}
	for t := 0; t < 4 && blen < 224; t++ {
		bits[blen] = 0
		blen++
	}
	for blen%8 != 0 {
		bits[blen] = 0
		blen++
	}
	var dc [28]byte
	full := blen / 8
	for i := 0; i < full; i++ {
		var v byte
		for j := 0; j < 8; j++ {
			v = (v << 1) | bits[i*8+j]
		}
		dc[i] = v
	}
	pads := [2]byte{0xec, 0x11}
	for pos, k := full, 0; pos < 28; pos, k = pos+1, k+1 {
		dc[pos] = pads[k%2]
	}
	var out [44]byte
	copy(out[:28], dc[:])
	rem := qrRemainder(dc[:], qrDivisor())
	copy(out[28:], rem[:])
	return out
}

type qrBuilder struct {
	modules [25][25]bool
	isFunc  [25][25]bool
}

func (q *qrBuilder) setFunc(x, y int, dark bool) {
	if x < 0 || y < 0 || x >= 25 || y >= 25 {
		return
	}
	q.modules[y][x] = dark
	q.isFunc[y][x] = true
}

func (q *qrBuilder) finder(cx, cy int) {
	for dy := -4; dy <= 4; dy++ {
		for dx := -4; dx <= 4; dx++ {
			adx, ady := absInt(dx), absInt(dy)
			dist := adx
			if ady > dist {
				dist = ady
			}
			q.setFunc(cx+dx, cy+dy, dist != 2 && dist != 4)
		}
	}
}

func (q *qrBuilder) alignment(cx, cy int) {
	for dy := -2; dy <= 2; dy++ {
		for dx := -2; dx <= 2; dx++ {
			adx, ady := absInt(dx), absInt(dy)
			dist := adx
			if ady > dist {
				dist = ady
			}
			q.setFunc(cx+dx, cy+dy, dist != 1)
		}
	}
}

func (q *qrBuilder) format(mask uint32) {
	rem := int(mask)
	for k := 0; k < 10; k++ {
		rem = (rem << 1) ^ ((rem >> 9) * 0x537)
	}
	bits := ((int(mask) << 10) | rem) ^ 0x5412
	bit := func(i int) bool { return (bits>>uint(i))&1 != 0 }
	for i := 0; i < 6; i++ {
		q.setFunc(8, i, bit(i))
	}
	q.setFunc(8, 7, bit(6))
	q.setFunc(8, 8, bit(7))
	q.setFunc(7, 8, bit(8))
	for i := 9; i < 15; i++ {
		q.setFunc(14-i, 8, bit(i))
	}
	for i := 0; i < 8; i++ {
		q.setFunc(24-i, 8, bit(i))
	}
	for i := 8; i < 15; i++ {
		q.setFunc(8, 25-15+i, bit(i))
	}
	q.setFunc(8, 25-8, true)
}

func absInt(v int) int {
	if v < 0 {
		return -v
	}
	return v
}

func buildQrMatrix(payload []byte) [25][25]bool {
	const n = 25
	var q qrBuilder
	for i := 0; i < n; i++ {
		even := i%2 == 0
		q.setFunc(6, i, even)
		q.setFunc(i, 6, even)
	}
	q.finder(3, 3)
	q.finder(21, 3)
	q.finder(3, 21)
	q.alignment(18, 18)
	q.format(0)

	cws := qrCodewords(payload)
	var bitStream [352]byte
	bpos := 0
	for _, b := range cws {
		for k := 7; k >= 0; k-- {
			bitStream[bpos] = (b >> uint(k)) & 1
			bpos++
		}
	}
	idx := 0
	for right := 24; right >= 1; right -= 2 {
		if right == 6 {
			right = 5
		}
		for vert := 0; vert < n; vert++ {
			for j := 0; j < 2; j++ {
				x := right - j
				upward := ((right + 1) & 2) == 0
				y := vert
				if upward {
					y = n - 1 - vert
				}
				if !q.isFunc[y][x] && idx < 352 {
					q.modules[y][x] = bitStream[idx] == 1
					idx++
				}
			}
		}
	}
	for y := 0; y < n; y++ {
		for x := 0; x < n; x++ {
			if !q.isFunc[y][x] && (x+y)%2 == 0 {
				q.modules[y][x] = !q.modules[y][x]
			}
		}
	}
	q.format(0)
	return q.modules
}

type qrBuffers struct {
	raw   []byte
	idat  bytes.Buffer
	zw    *zlib.Writer
	final bytes.Buffer
}

var qrPool = sync.Pool{
	New: func() any {
		b := &qrBuffers{raw: make([]byte, qrStride*qrPx)}
		zw, err := zlib.NewWriterLevel(&b.idat, zlib.BestSpeed)
		if err != nil {
			panic(err)
		}
		b.zw = zw
		return b
	},
}

func qr(w http.ResponseWriter, r *http.Request) {
	bmp := buildQrMatrix([]byte(qrPayload))
	const scale = 12
	bufs := qrPool.Get().(*qrBuffers)
	defer qrPool.Put(bufs)
	raw := bufs.raw
	tail := qrRowBytes*8 - qrPx
	var white [qrRowBytes]byte
	for i := range white {
		white[i] = 0xff
	}
	white[qrRowBytes-1] = 0xff << uint(tail)
	var row [qrRowBytes]byte
	for mr := 0; mr < 33; mr++ {
		row = white
		mi := mr - 4
		if mi >= 0 && mi < 25 {
			for mx := 0; mx < 25; mx++ {
				if bmp[mi][mx] {
					base := (mx + 4) * scale
					for x := base; x < base+scale; x++ {
						row[x>>3] &^= byte(0x80 >> uint(x&7))
					}
				}
			}
		}
		for dy := 0; dy < scale; dy++ {
			off := (mr*scale + dy) * qrStride
			raw[off] = 0
			copy(raw[off+1:off+1+qrRowBytes], row[:])
		}
	}
	bufs.idat.Reset()
	bufs.zw.Reset(&bufs.idat)
	if _, err := bufs.zw.Write(raw); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"png error"}`)
		return
	}
	if err := bufs.zw.Close(); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"png error"}`)
		return
	}
	final := &bufs.final
	final.Reset()
	final.WriteString("\x89PNG\r\n\x1a\n")
	final.Write(qrIHDR)
	var lenb [4]byte
	putBE32(lenb[:], uint32(bufs.idat.Len()))
	final.Write(lenb[:])
	final.Write(qrTagIDAT)
	final.Write(bufs.idat.Bytes())
	crc := crc32.Update(0, crc32.IEEETable, qrTagIDAT)
	crc = crc32.Update(crc, crc32.IEEETable, bufs.idat.Bytes())
	putBE32(lenb[:], crc)
	final.Write(lenb[:])
	final.Write(qrIEND)
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Content-Length", strconv.Itoa(final.Len()))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(final.Bytes())
}
