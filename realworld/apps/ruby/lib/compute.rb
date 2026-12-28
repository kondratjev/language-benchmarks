require "json"
require "net/http"
require "openssl"
require "stringio"
require "uri"
require "zlib"

# POST /parse, GET /large-json, GET /nested, GET /aggregate, POST /hash,
# GET /stream, GET /delay (mirrors Go compute.go/nested.go/delay.go/media.go).
module ComputeHandlers
  STREAM_CHUNK = Array.new(64 * 1024) { |i| (i * 31 + 7) & 0xff }.pack("C*").freeze
  STREAM_PARTS = 16

  def handle_parse
    begin
      request.body.rewind
    rescue StandardError
      nil
    end
    begin
      raw = request.body.read(4 << 20) || ""
    rescue StandardError
      return error_json(400, "bad request")
    end

    begin
      items = JSON.parse(raw)
    rescue StandardError
      return error_json(400, "bad request")
    end
    return error_json(400, "bad request") unless items.is_a?(Array)
    return error_json(400, "bad request") unless items.all? { |it| it.is_a?(Hash) }

    sum = 0
    items.each do |it|
      v = it["value"]
      sum += v.is_a?(Numeric) ? v.to_i : 0
    end
    json_body({ "count" => items.length, "sum" => sum })
  end

  def handle_large_json
    buf = String.new(encoding: Encoding::BINARY)
    buf << "["
    2000.times do |i|
      buf << "," if i > 0
      buf << "{\"id\":#{i},\"name\":\"user-#{i}\",\"email\":\"user-#{i}@example.com\"," \
             "\"active\":#{i.even? ? "true" : "false"},\"score\":#{(i * 37) % 1000}}"
    end
    buf << "]\n"

    accept = request.env["HTTP_ACCEPT_ENCODING"] || ""
    if accept.include?("gzip")
      io = StringIO.new(String.new(encoding: Encoding::BINARY))
      gz = Zlib::GzipWriter.new(io, 6)
      gz.mtime = 0
      gz.write(buf)
      gz.close
      gzipped = io.string
      status 200
      content_type :json
      response.headers["Content-Encoding"] = "gzip"
      response.headers["Content-Length"] = gzipped.bytesize.to_s
      gzipped
    else
      status 200
      content_type :json
      buf
    end
  end

  def handle_nested
    buf = String.new(encoding: Encoding::BINARY)
    nested_append(buf, 0, 0)
    buf << "\n"
    status 200
    content_type :json
    buf
  end

  def handle_aggregate
    base = (ENV["SLOW_BASE"] || "http://bench-slow:9000").sub(%r{/+\z}, "")
    queue = Queue.new
    threads = %w[a b c].map do |name|
      Thread.new do
        begin
          uri = URI.parse("#{base}/#{name}")
          resp = Net::HTTP.get_response(uri)
          data = JSON.parse(resp.body)
          queue << data["value"].to_i
        rescue StandardError
          queue << nil
        end
      end
    end
    values = Array.new(3) { queue.pop }
    threads.each(&:join)
    return error_json(502, "upstream error") if values.any?(&:nil?)

    json_body({ "ok" => true, "sum" => values.sum })
  end

  def handle_hash
    begin
      request.body.rewind
    rescue StandardError
      nil
    end
    begin
      data = request.body.read(8 << 20) || ""
    rescue StandardError
      return error_json(400, "bad request")
    end
    json_body({
      "sha256" => OpenSSL::Digest::SHA256.hexdigest(data),
      "bytes" => data.bytesize
    })
  end

  def handle_stream_data
    status 200
    content_type "application/octet-stream"
    response.headers["Content-Length"] = (STREAM_CHUNK.bytesize * STREAM_PARTS).to_s
    chunk = STREAM_CHUNK
    stream do |out|
      STREAM_PARTS.times { out << chunk }
    end
  end

  def handle_delay
    ms = 10
    raw = params["ms"] || params[:ms]
    unless raw.nil? || raw.to_s.empty?
      begin
        ms = Integer(raw)
      rescue StandardError
        ms = 10 # Go strconv.Atoi error keeps the default
      end
    end
    ms = 0 if ms < 0
    ms = 1000 if ms > 1000
    sleep(ms / 1000.0) if ms > 0
    json_body({ "ms" => ms })
  end

  private

  def nested_append(buf, depth, acc)
    buf << "{\"v\":#{depth * 1000 + acc}"
    if depth < 6
      buf << ",\"c\":["
      4.times do |i|
        buf << "," if i > 0
        nested_append(buf, depth + 1, acc * 4 + i)
      end
      buf << "]"
    end
    buf << "}"
    buf
  end
end
