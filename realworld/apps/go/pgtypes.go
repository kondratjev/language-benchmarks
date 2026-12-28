package main

import (
	"bytes"
	"encoding/hex"
	"net/http"
	"time"

	json "github.com/goccy/go-json"
	"github.com/jackc/pgx/v5/pgtype"
)

type pgTypesRow struct {
	I2   int16           `json:"i2"`
	I4   int32           `json:"i4"`
	I8   int64           `json:"i8"`
	Num  json.RawMessage `json:"num"`
	F4   float32         `json:"f4"`
	F8   float64         `json:"f8"`
	B    bool            `json:"b"`
	Txt  string          `json:"txt"`
	Vc   string          `json:"vc"`
	Bp   string          `json:"bp"`
	Uu   string          `json:"uu"`
	D    string          `json:"d"`
	Ts   string          `json:"ts"`
	Tstz string          `json:"tstz"`
	Js   json.RawMessage `json:"js"`
	Ia   []int32         `json:"ia"`
	Ta   []string        `json:"ta"`
	By   string          `json:"by"`
}

func (a *app) pgTypes(w http.ResponseWriter, r *http.Request) {
	rows, err := a.pool.Query(a.ctx, `
		SELECT i::smallint, i::integer, (1234567890123)::bigint + i,
			(12345.670)::numeric(14,3), 1.5::real, -0.125::double precision, true,
			'txt-' || i::text, ('vc-' || i::text)::varchar(20), 'ab'::char(8),
			'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'::uuid,
			date '2024-02-29', timestamp '2024-02-29 12:34:56.789',
			timestamptz '2024-02-29 12:34:56.789+00',
			'{"k":1,"arr":[1,2],"s":"é"}'::jsonb,
			ARRAY[1,-2,i]::integer[], ARRAY['a','b,c','d"e']::text[],
			'\xdeadbeef'::bytea
		FROM generate_series(1, $1) AS i`, 50)
	if err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	defer rows.Close()
	out := make([]pgTypesRow, 0, 50)
	for rows.Next() {
		var (
			i2      int16
			i4      int32
			i8      int64
			num     string
			f4      float32
			f8      float64
			b       bool
			txt, vc string
			bp      string
			uu      pgtype.UUID
			d, ts   time.Time
			tstz    time.Time
			js      []byte
			ia      []int32
			ta      []string
			by      []byte
		)
		if err := rows.Scan(&i2, &i4, &i8, &num, &f4, &f8, &b, &txt, &vc, &bp, &uu, &d, &ts, &tstz, &js, &ia, &ta, &by); err != nil {
			writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
			return
		}
		var jsCompact bytes.Buffer
		if err := json.Compact(&jsCompact, js); err != nil {
			writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
			return
		}
		out = append(out, pgTypesRow{
			I2: i2, I4: i4, I8: i8, Num: json.RawMessage(num),
			F4: f4, F8: f8, B: b, Txt: txt, Vc: vc, Bp: bp,
			Uu:   uu.String(),
			D:    d.Format("2006-01-02"),
			Ts:   ts.Format("2006-01-02T15:04:05.000"),
			Tstz: tstz.UTC().Format("2006-01-02T15:04:05.000Z"),
			Js:   json.RawMessage(jsCompact.Bytes()),
			Ia:   ia, Ta: ta,
			By: "\\x" + hex.EncodeToString(by),
		})
	}
	if err := rows.Err(); err != nil {
		writeRaw(w, http.StatusInternalServerError, `{"error":"db error"}`)
		return
	}
	writeJSON(w, http.StatusOK, out)
}
