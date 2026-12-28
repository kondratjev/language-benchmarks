# frozen_string_literal: true

require "base64"
require "json"
require "time"
require "uri"
require "msgpack"
require "json_schemer"

JSON_ITERS = 100_000
REGEX_ITERS = 100_000
MSGPACK_ITERS = 200_000
MP_PAYLOAD = {
  "id" => 12_345,
  "name" => "benchmark-user",
  "active" => true,
  "score" => 98.5,
  "tags" => %w[alpha beta gamma],
  "meta" => { "region" => "eu-west-1", "level" => 7, "notes" => %w[one two three] },
  "values" => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
}.freeze
PAYLOAD = '{"id":12345,"name":"benchmark-user","active":true,"score":98.5,"tags":["alpha","beta","gamma"],"meta":{"region":"eu-west-1","level":7,"notes":["one","two","three"]},"values":[1,2,3,4,5,6,7,8,9,10]}'
REGEX_PATTERN = /\A[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\z/
REGEX_INPUTS = [
  "alice@example.com",
  "bob.smith+tag@sub.example.co.uk",
  "not-an-email",
  "user@localhost",
  "USER@EXAMPLE.COM",
  "a@b.cd",
  "a@b.c",
  "first.last@domain.io",
  "first..last@domain.io",
  "user@domain..com",
  "user@-domain.com",
  "test_123@example.org",
  "test@sub-domain.example.com",
  " space@example.com",
  "user@example.com ",
  "plainaddress"
].freeze
BASE64_BYTES = 65_536
BASE64_ITERS = 200
HTML_BYTES = 65_536
HTML_ITERS = 1000
HTML_PATTERN = [
  97, 98, 60, 38, 62, 34, 39, 32, 10, 208, 159, 209, 128, 208, 184, 208, 178,
  208, 181, 209, 130, 240, 159, 154, 128, 32, 32, 32, 32, 32, 32, 32
].pack("C*").freeze
HTML_ESCAPE = {
  "&" => "&amp;",
  "<" => "&lt;",
  ">" => "&gt;",
  '"' => "&quot;",
  "'" => "&#39;"
}.freeze
URL_ITERS = 2000
URL_TARGETS = [
  "https://api.example.com:8443/api/v1/links/code-0001?page=2&limit=50&sort=clicks&filter=active",
  "https://api.example.com:8443/api/v1/search?q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
  "https://api.example.com:8443/api/v1/items/42?user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Fa%3D1",
  "https://api.example.com:8443/api/v1/report?from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
  "https://api.example.com:8443/api/v1/form?name=John+Doe&city=Saint+Petersburg&note=hello%20world&tags=alpha&flag=b",
  "https://api.example.com:8443/api/v1/notes?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82+%D0%BC%D0%B8%D1%80&pair=%F0%9F%9A%80%2B1",
  "https://api.example.com:8443/api/v1/encode?q=%E2%82%AC100&callback=cb_42&mode=fast",
  "https://api.example.com:8443/api/v1/list?ids=1%2C2%2C3%2C4%2C5&offset=100&limit=25&fields=id%2Cname%2Cscore"
].freeze
FORM_BODIES = [
  "page=2&limit=50&sort=clicks&filter=active",
  "q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
  "user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Ffoo%3Dbar",
  "from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory"
].freeze
JSON_SCHEMA_DOC = '{"type":"object","required":["id","name","score","tags","child"],"properties":{"id":{"type":"integer","minimum":0},"name":{"type":"string","pattern":"^[a-z][a-z0-9_-]*$"},"score":{"type":"number","minimum":0,"maximum":100},"tags":{"type":"array","items":{"type":"string"},"minItems":1},"child":{"type":"object","required":["flag"],"properties":{"flag":{"type":"boolean"}}},"note":{"type":"string"}},"additionalProperties":false}'

def regex_bench
  matches = 0
  REGEX_ITERS.times do
    REGEX_INPUTS.each { |s| matches += 1 if REGEX_PATTERN.match?(s) }
  end
  matches
end

def json_bench
  acc = 0
  JSON_ITERS.times do
    v = JSON.parse(PAYLOAD)
    s = JSON.generate(v)
    acc += s.length + v["meta"]["level"]
  end
  acc
end

def msgpack_bench
  seed = MessagePack.pack(MP_PAYLOAD)
  acc = 0
  MSGPACK_ITERS.times do
    v = MessagePack.unpack(seed)
    b = MessagePack.pack(v)
    acc += b.bytesize + v["id"] + v["meta"]["level"] + v["values"].sum
  end
  acc
end

def ndjson_bench(path)
  matched = 0
  id_sum = 0
  lat_sum = 0
  File.foreach(path) do |line|
    next if line.strip.empty?

    ev = JSON.parse(line)
    next unless ev["ok"] == true && ev["status"] < 500

    matched += 1
    id_sum += ev["id"]
    lat_sum += (ev["latency_ms"] * 100).round
  end
  "#{matched}:#{id_sum}:#{lat_sum}"
end

def base64_bench
  buf = Array.new(BASE64_BYTES) { |i| (i * 31 + 7) & 0xFF }.pack("C*")
  acc = 0
  BASE64_ITERS.times do
    enc = Base64.strict_encode64(buf)
    dec = Base64.strict_decode64(enc)
    if dec.bytesize != buf.bytesize || dec.getbyte(0) != buf.getbyte(0) ||
       dec.getbyte(-1) != buf.getbyte(-1)
      raise "base64 failed"
    end

    acc += enc.length + enc.getbyte(0) + enc.getbyte(-1) + dec.getbyte(0) + dec.getbyte(-1)
  end
  acc
end

def html_bench
  input = HTML_PATTERN * (HTML_BYTES / 32)
  escaped = nil
  HTML_ITERS.times do
    s = input.dup.force_encoding(Encoding::UTF_8)
    raise "invalid utf-8" unless s.valid_encoding?

    escaped = s.gsub(/[&<>"']/, HTML_ESCAPE)
  end
  h = 2_166_136_261
  escaped.each_byte do |byte|
    h ^= byte
    h = (h * 16_777_619) & 0xFFFF_FFFF
  end
  h
end

def url_bench
  acc = 0
  URL_ITERS.times do
    URL_TARGETS.each do |target|
      u = URI.parse(target)
      acc += u.scheme.bytesize + u.host.bytesize + (u.port || 0) + u.path.bytesize
      URI.decode_www_form(u.query).each { |k, v| acc += k.bytesize + v.bytesize }
    end
    FORM_BODIES.each do |form|
      URI.decode_www_form(form).each { |k, v| acc += k.bytesize + v.bytesize }
    end
  end
  acc
end

def datetime_bench
  acc = 0
  10_000.times do |i|
    epoch = 1_700_000_000 + i * 10_007
    s = Time.at(epoch).utc.strftime("%Y-%m-%dT%H:%M:%SZ")
    acc += Time.parse(s).to_i
  end
  acc
end

def jsonschema_bench
  schemer = JSONSchemer.schema(JSON.parse(JSON_SCHEMA_DOC))
  valid = 0
  2000.times do |i|
    name = "user-#{i}"
    score = i % 101
    tags = ["t#{i % 7}"]
    child = { "flag" => i.even? }
    case i % 5
    when 1 then score = 150
    when 2 then name = "BAD NAME"
    when 3 then tags = nil
    when 4 then child = { "flag" => "yes" }
    end
    doc = { "id" => i, "name" => name, "score" => score }
    doc["tags"] = tags if tags
    doc["child"] = child
    valid += 1 if schemer.valid?(doc)
  end
  valid
end
