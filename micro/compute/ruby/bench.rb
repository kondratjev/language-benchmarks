require "json"

require_relative "math"
require_relative "text"
require_relative "crypto"
require_relative "compression"
require_relative "runtime"

def report(name, ms, checksum, size = nil)
  row = {"bench" => name, "ms" => ms.round(3), "checksum" => checksum.to_s}
  row["size"] = size unless size.nil?
  puts JSON.generate(row)
end

def now_ms
  Process.clock_gettime(Process::CLOCK_MONOTONIC) * 1000.0
end

only = (ENV["MICRO_ONLY"] || "").split(",").reject(&:empty?)
want = ->(name) { only.empty? || only.include?(name) }

if want.call("fib")
  t = now_ms
  r = fib(FIB_N)
  report("fib", now_ms - t, r)
end

if want.call("sieve")
  t = now_ms
  r = sieve(SIEVE_N)
  report("sieve", now_ms - t, r)
end

if want.call("hash") || want.call("sha256")
  buf = (0...HASH_BYTES).map { |i| (i * 31 + 7) & 0xff }.pack("C*")
  if want.call("hash")
    t = now_ms
    r = fnv1a(buf, HASH_PASSES)
    report("hash", now_ms - t, r)
  end
  if want.call("sha256")
    t = now_ms
    r = sha256_bench(buf)
    report("sha256", now_ms - t, r)
  end
end

if want.call("gzip")
  input = GZIP_PATTERN.b * (GZIP_BYTES / GZIP_PATTERN.bytesize + 1)
  input = input.byteslice(0, GZIP_BYTES)
  t = now_ms
  acc, size, out = gzip_bench(input)
  report("gzip", now_ms - t, "#{fnv1a(out, 1)}:#{acc}", size)
end

if want.call("brotli")
  input = GZIP_PATTERN.b * (GZIP_BYTES / GZIP_PATTERN.bytesize + 1)
  input = input.byteslice(0, GZIP_BYTES)
  t = now_ms
  acc, size, out = brotli_bench(input)
  report("brotli", now_ms - t, "#{fnv1a(out, 1)}:#{acc}", size)
end

if want.call("regex")
  t = now_ms
  r = regex_bench
  report("regex", now_ms - t, r)
end

if want.call("sort")
  t = now_ms
  r = sort_bench
  report("sort", now_ms - t, r)
end

if want.call("alloc")
  t = now_ms
  r = alloc_bench
  report("alloc", now_ms - t, r)
end

if want.call("json")
  t = now_ms
  r = json_bench
  report("json", now_ms - t, r)
end

if want.call("msgpack")
  t = now_ms
  r = msgpack_bench
  report("msgpack", now_ms - t, r)
end

if want.call("dot")
  t = now_ms
  r = dot_bench
  report("dot", now_ms - t, r)
end

if want.call("lru")
  t = now_ms
  r = lru_bench
  report("lru", now_ms - t, r)
end

if want.call("ed25519")
  cs, ms = ed25519_bench
  report("ed25519", ms, cs)
end

if want.call("base64")
  t = now_ms
  r = base64_bench
  report("base64", now_ms - t, r)
end

if want.call("html")
  t = now_ms
  r = html_bench
  report("html", now_ms - t, r)
end

if want.call("hmac")
  cs, ms = hmac_bench
  report("hmac", ms, cs)
end

if want.call("matmul")
  t = now_ms
  r = matmul_bench
  report("matmul", now_ms - t, r)
end

if want.call("aesgcm")
  cs, ms = aes_gcm_bench
  report("aesgcm", ms, cs)
end

if want.call("url")
  t = now_ms
  r = url_bench
  report("url", now_ms - t, r)
end

if want.call("datetime")
  t = now_ms
  r = datetime_bench
  report("datetime", now_ms - t, r)
end

if want.call("bigint")
  t = now_ms
  r = bigint_bench
  report("bigint", now_ms - t, r)
end

if want.call("jsonschema")
  t = now_ms
  r = jsonschema_bench
  report("jsonschema", now_ms - t, r)
end

if want.call("ndjson")
  t = now_ms
  r = ndjson_bench(ARGV[0] || "data/events.ndjson")
  report("ndjson", now_ms - t, r)
end

if want.call("spawn")
  t = now_ms
  r = spawn_bench
  report("spawn", now_ms - t, r)
end
