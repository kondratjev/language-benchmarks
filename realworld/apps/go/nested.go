package main

import (
	"net/http"
)

type nestedNode struct {
	V int           `json:"v"`
	C []*nestedNode `json:"c,omitempty"`
}

func buildNested(depth, acc int) *nestedNode {
	n := &nestedNode{V: depth*1000 + acc}
	if depth < 6 {
		for i := 0; i < 4; i++ {
			n.C = append(n.C, buildNested(depth+1, acc*4+i))
		}
	}
	return n
}

func nestedHandler(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, buildNested(0, 0))
}
