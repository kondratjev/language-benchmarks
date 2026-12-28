package main

import (
	"slices"
	"time"
)

const (
	sortN  = 2_000_000
	allocN = 500_000
	spawnN = 100_000
)

type allocRec struct {
	id int
	v  int
}

func sortBench() uint64 {
	arr := make([]uint32, sortN)
	x := uint32(2463534242)
	for i := 0; i < sortN; i++ {
		x ^= x << 13
		x ^= x >> 17
		x ^= x << 5
		arr[i] = x
	}
	start := time.Now()
	slices.Sort(arr)
	var sum uint64
	for _, v := range arr {
		sum += uint64(v)
	}
	report("sort", start, sum)
	return sum
}

func allocBench() int64 {
	start := time.Now()
	// 10 reps: steady-state timing, same checksum
	var recs []allocRec
	var total int64
	for rep := 0; rep < 10; rep++ {
		recs = make([]allocRec, 0, allocN)
		for i := 0; i < allocN; i++ {
			recs = append(recs, allocRec{id: i, v: (i * 17) % 1000})
		}
		total = 0
		for _, r := range recs {
			if r.id%2 == 0 {
				total += int64(r.v)
			}
		}
	}
	report("alloc", start, total)
	return total
}

func spawnBench() int64 {
	start := time.Now()
	ch := make(chan int, spawnN)
	for i := 0; i < spawnN; i++ {
		go func(i int) {
			ch <- (i*31 + 7) % 1000
		}(i)
	}
	var total int64
	for i := 0; i < spawnN; i++ {
		total += int64(<-ch)
	}
	report("spawn", start, total)
	return total
}
