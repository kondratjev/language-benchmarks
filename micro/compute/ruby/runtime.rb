SORT_N = 2_000_000
ALLOC_N = 500_000
SPAWN_N = 100_000

AllocRecord = Struct.new(:id, :v)

def sort_bench
  arr = Array.new(SORT_N)
  x = 2463534242
  SORT_N.times do |i|
    x ^= (x << 13) & 0xFFFFFFFF
    x ^= x >> 17
    x ^= (x << 5) & 0xFFFFFFFF
    x &= 0xFFFFFFFF
    arr[i] = x
  end
  arr.sort!
  arr.sum
end

def alloc_bench
  total = 0
  10.times do
    recs = []
    ALLOC_N.times do |i|
      recs << AllocRecord.new(i, (i * 17) % 1000)
    end
    total = 0
    recs.each do |r|
      total += r.v if (r.id % 2).zero?
    end
  end
  total
end

def spawn_bench
  fibers = Array.new(SPAWN_N) do |i|
    Fiber.new { (i * 31 + 7) % 1000 }
  end
  total = 0
  fibers.each do |f|
    total += f.resume
  end
  total
end
