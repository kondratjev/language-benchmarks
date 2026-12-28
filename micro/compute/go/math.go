package main

import (
	"math"
	"math/big"
	"time"
)

const (
	fibN    = 38
	sieveN  = 50_000_000
	dotN    = 4_000_000
	mmN     = 120
	mmIters = 3
	lruCap  = 4096
	lruOps  = 500_000
	lruKeys = 100_000
)

func fib(n int64) int64 {
	if n < 2 {
		return n
	}
	return fib(n-1) + fib(n-2)
}

func sieve(n int) int {
	composite := make([]byte, n)
	count := 0
	for i := 2; i < n; i++ {
		if composite[i] == 0 {
			count++
			if i*i < n {
				for j := i * i; j < n; j += i {
					composite[j] = 1
				}
			}
		}
	}
	return count
}

func dotBench() int64 {
	a := make([]float64, dotN)
	b := make([]float64, dotN)
	for i := 0; i < dotN; i++ {
		a[i] = float64(i%1024) * 0.5
		b[i] = float64((i*31+7)%1024) * 0.25
	}
	start := time.Now()
	// 5 reps: steady-state timing, same checksum
	var sum float64
	for rep := 0; rep < 5; rep++ {
		sum = 0
		for i := 0; i < dotN; i++ {
			sum += a[i] * b[i]
		}
	}
	checksum := int64(math.Round(sum * 8))
	report("dot", start, checksum)
	return checksum
}

type lruNode struct {
	key        uint32
	val        uint32
	prev, next *lruNode
}

func lruBench() int64 {
	cache := make(map[uint32]*lruNode, lruCap*2)
	var head, tail *lruNode
	unlink := func(n *lruNode) {
		if n.prev != nil {
			n.prev.next = n.next
		} else {
			head = n.next
		}
		if n.next != nil {
			n.next.prev = n.prev
		} else {
			tail = n.prev
		}
		n.prev, n.next = nil, nil
	}
	pushFront := func(n *lruNode) {
		n.next = head
		if head != nil {
			head.prev = n
		} else {
			tail = n
		}
		head = n
	}
	start := time.Now()
	var acc int64
	x := uint32(2463534242)
	for op := 0; op < lruOps; op++ {
		x ^= x << 13
		x ^= x >> 17
		x ^= x << 5
		key := x % lruKeys
		if n, ok := cache[key]; ok {
			acc += int64(n.val)
			if n != head {
				unlink(n)
				pushFront(n)
			}
		} else {
			n := &lruNode{key: key, val: uint32((op*31 + 7) % 1000)}
			cache[key] = n
			pushFront(n)
			if len(cache) > lruCap {
				old := tail
				unlink(old)
				delete(cache, old.key)
				acc += int64(old.val)
			}
		}
	}
	report("lru", start, acc)
	return acc
}

func matmulBench() int64 {
	a := make([][]float64, mmN)
	b := make([][]float64, mmN)
	c := make([][]float64, mmN)
	for i := 0; i < mmN; i++ {
		a[i] = make([]float64, mmN)
		b[i] = make([]float64, mmN)
		c[i] = make([]float64, mmN)
		for j := 0; j < mmN; j++ {
			a[i][j] = float64((i*31+j*17)%1000) / 1000.0
			b[i][j] = float64((i*13+j*29)%1000) / 1000.0
		}
	}
	start := time.Now()
	var total float64
	for it := 0; it < mmIters; it++ {
		total = 0
		for i := 0; i < mmN; i++ {
			ai := a[i]
			ci := c[i]
			for j := 0; j < mmN; j++ {
				var sum float64
				for k := 0; k < mmN; k++ {
					sum += ai[k] * b[k][j]
				}
				ci[j] = sum
				total += sum
			}
		}
	}
	checksum := int64(math.Round(total * 1000))
	report("matmul", start, checksum)
	return checksum
}

// bigint: 2000! via math/big; checksum = value mod 1000000007.
func bigintBench() int64 {
	acc := big.NewInt(1)
	for i := int64(2); i <= 2000; i++ {
		acc.Mul(acc, big.NewInt(i))
	}
	mod := new(big.Int).Mod(acc, big.NewInt(1000000007))
	return mod.Int64()
}
