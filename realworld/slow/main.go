package main

import (
	"encoding/json"
	"net/http"
	"strconv"
	"time"
)

type slowResp struct {
	Name  string `json:"name"`
	Value int    `json:"value"`
}

func main() {
	services := map[string]int{"a": 1, "b": 2, "c": 3}
	for name, val := range services {
		name, val := name, val
		http.HandleFunc("/"+name, func(w http.ResponseWriter, r *http.Request) {
			ms := 75
			if v := r.URL.Query().Get("ms"); v != "" {
				if n, err := strconv.Atoi(v); err == nil {
					ms = n
				}
			}
			time.Sleep(time.Duration(ms) * time.Millisecond)
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(slowResp{Name: name, Value: val})
		})
	}
	_ = http.ListenAndServe("0.0.0.0:9000", nil)
}
