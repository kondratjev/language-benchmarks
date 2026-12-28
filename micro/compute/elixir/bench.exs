Code.require_file("math.exs", __DIR__)
Code.require_file("crypto.exs", __DIR__)
Code.require_file("text.exs", __DIR__)
Code.require_file("compression.exs", __DIR__)
Code.require_file("runtime.exs", __DIR__)

defmodule Bench do
  def main(args) do
    path = List.first(args) || "data/events.ndjson"

    only =
      System.get_env("MICRO_ONLY", "")
      |> String.split(",", trim: true)
      |> MapSet.new()

    want? = fn name -> MapSet.size(only) == 0 or MapSet.member?(only, name) end

    if want?.("fib") do
      t = now_ms()
      r = Bench.Math.fib()
      report("fib", now_ms() - t, r)
    end

    if want?.("sieve") do
      t = now_ms()
      r = Bench.Math.sieve()
      report("sieve", now_ms() - t, r)
    end

    if want?.("hash") or want?.("sha256") do
      buf = Bench.Crypto.hash_buf()

      if want?.("hash") do
        t = now_ms()
        r = Bench.Crypto.hash_bench(buf)
        report("hash", now_ms() - t, r)
      end

      if want?.("sha256") do
        t = now_ms()
        r = Bench.Crypto.sha256_bench(buf)
        report("sha256", now_ms() - t, r)
      end
    end

    if want?.("gzip") do
      gz_input = Bench.Compression.gzip_input()
      t = now_ms()
      {acc, size, out} = Bench.Compression.gzip_bench(gz_input)
      ms = now_ms() - t
      report_size("gzip", ms, "#{Bench.Crypto.fnv1a(out, 1)}:#{acc}", size)
    end

    if want?.("brotli") do
      br_input = Bench.Compression.brotli_input()
      t = now_ms()
      {acc, size, out} = Bench.Compression.brotli_bench(br_input)
      ms = now_ms() - t
      report_size("brotli", ms, "#{Bench.Crypto.fnv1a(out, 1)}:#{acc}", size)
    end

    if want?.("regex") do
      t = now_ms()
      r = Bench.Text.regex_bench()
      report("regex", now_ms() - t, r)
    end

    if want?.("sort") do
      t = now_ms()
      r = Bench.Math.sort_bench()
      report("sort", now_ms() - t, r)
    end

    if want?.("alloc") do
      t = now_ms()
      r = Bench.Math.alloc_bench()
      report("alloc", now_ms() - t, r)
    end

    if want?.("json") do
      t = now_ms()
      r = Bench.Text.json_bench()
      report("json", now_ms() - t, r)
    end

    if want?.("msgpack") do
      t = now_ms()
      r = Bench.Text.msgpack_bench()
      report("msgpack", now_ms() - t, r)
    end

    if want?.("dot") do
      t = now_ms()
      r = Bench.Math.dot_bench()
      report("dot", now_ms() - t, r)
    end

    if want?.("lru") do
      t = now_ms()
      r = Bench.Math.lru_bench()
      report("lru", now_ms() - t, r)
    end

    if want?.("ed25519") do
      t = now_ms()
      r = Bench.Crypto.ed25519_bench()
      report("ed25519", now_ms() - t, r)
    end

    if want?.("base64") do
      buf = Bench.Text.base64_buf()
      t = now_ms()
      r = Bench.Text.base64_bench(buf)
      report("base64", now_ms() - t, r)
    end

    if want?.("html") do
      input = Bench.Text.html_input()
      t = now_ms()
      escaped = Bench.Text.html_bench(input)
      report("html", now_ms() - t, Bench.Crypto.fnv1a(escaped, 1))
    end

    if want?.("hmac") do
      {key, msg} = Bench.Crypto.hmac_input()
      t = now_ms()
      digest = Bench.Crypto.hmac_bench(key, msg)
      report("hmac", now_ms() - t, Base.encode16(digest, case: :lower))
    end

    if want?.("matmul") do
      t = now_ms()
      r = Bench.Math.matmul_bench()
      report("matmul", now_ms() - t, r)
    end

    if want?.("aesgcm") do
      t = now_ms()
      r = Bench.Crypto.aes_bench()
      report("aesgcm", now_ms() - t, r)
    end

    if want?.("url") do
      t = now_ms()
      r = Bench.Text.url_bench()
      report("url", now_ms() - t, r)
    end

    if want?.("ndjson") do
      t = now_ms()
      r = Bench.Text.ndjson_bench(path)
      report("ndjson", now_ms() - t, r)
    end

    if want?.("datetime") do
      t = now_ms()
      r = Bench.Text.datetime_bench()
      report("datetime", now_ms() - t, r)
    end

    if want?.("bigint") do
      t = now_ms()
      r = Bench.Math.bigint_bench()
      report("bigint", now_ms() - t, r)
    end

    if want?.("jsonschema") do
      t = now_ms()
      r = Bench.Text.jsonschema_bench()
      report("jsonschema", now_ms() - t, r)
    end

    if want?.("spawn") do
      t = now_ms()
      r = Bench.Runtime.spawn_bench()
      report("spawn", now_ms() - t, r)
    end
  end

  defp now_ms, do: System.monotonic_time(:microsecond) / 1000.0

  defp report_size(name, ms, checksum, size) do
    IO.puts(
      JSON.encode!(%{
        "bench" => name,
        "ms" => Float.round(ms, 3),
        "checksum" => to_string(checksum),
        "size" => size
      })
    )
  end

  defp report(name, ms, checksum) do
    IO.puts(
      JSON.encode!(%{
        "bench" => name,
        "ms" => Float.round(ms, 3),
        "checksum" => to_string(checksum)
      })
    )
  end
end

Bench.main(System.argv())
