# frozen_string_literal: true

FIB_N = 38
SIEVE_N = 50_000_000
DOT_N = 4_000_000
LRU_CAP = 4096
LRU_OPS = 500_000
LRU_KEYS = 100_000
MM_N = 120
MM_ITERS = 3

def fib(n)
  return n if n < 2

  fib(n - 1) + fib(n - 2)
end

def sieve(n)
  composite = "\x00".b * n
  count = 0
  i = 2
  while i < n
    if composite.getbyte(i).zero?
      count += 1
      if i * i < n
        j = i * i
        while j < n
          composite.setbyte(j, 1)
          j += i
        end
      end
    end
    i += 1
  end
  count
end

def dot_bench
  a = Array.new(DOT_N) { |i| (i % 1024) * 0.5 }
  b = Array.new(DOT_N) { |i| ((i * 31 + 7) % 1024) * 0.25 }
  sum = 0.0
  5.times do
    sum = 0.0
    i = 0
    while i < DOT_N
      sum += a[i] * b[i]
      i += 1
    end
  end
  (sum * 8).round
end

def lru_bench
  cache = {}
  acc = 0
  x = 2_463_534_242
  LRU_OPS.times do |op|
    x ^= (x << 13) & 0xFFFF_FFFF
    x ^= x >> 17
    x ^= (x << 5) & 0xFFFF_FFFF
    x &= 0xFFFF_FFFF
    key = x % LRU_KEYS
    if (v = cache[key])
      acc += v
      cache.delete(key)
      cache[key] = v
    else
      val = (op * 31 + 7) % 1000
      cache[key] = val
      if cache.size > LRU_CAP
        oldest, ev = cache.first
        cache.delete(oldest)
        acc += ev
      end
    end
  end
  acc
end

def matmul_bench
  n = MM_N
  a = Array.new(n) { |i| Array.new(n) { |j| ((i * 31 + j * 17) % 1000) / 1000.0 } }
  b = Array.new(n) { |i| Array.new(n) { |j| ((i * 13 + j * 29) % 1000) / 1000.0 } }
  c = Array.new(n) { Array.new(n, 0.0) }
  total = 0.0
  MM_ITERS.times do
    total = 0.0
    i = 0
    while i < n
      ai = a[i]
      ci = c[i]
      j = 0
      while j < n
        s = 0.0
        k = 0
        while k < n
          s += ai[k] * b[k][j]
          k += 1
        end
        ci[j] = s
        total += s
        j += 1
      end
      i += 1
    end
  end
  (total * 1000).round
end

def bigint_bench
  acc = 1
  (2..2000).each { |i| acc *= i }
  acc % 1_000_000_007
end
