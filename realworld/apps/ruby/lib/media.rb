require "fileutils"
require "aws-sdk-s3"

# Media handlers (upload / S3 create+read / static file), mirroring Go
# media.go + static.go and Dart media.dart. Included into BenchApp.
module MediaHandlers
  UPLOAD_DIR = "/tmp/upload"
  UPLOAD_SLOTS = 2
  STATIC_PATH = "/tmp/static.bin"
  STATIC_SIZE = 256 * 1024
  MEDIA_BODY_LIMIT = 4 * 1024 * 1024

  class << self
    def env_or(key, fallback)
      v = ENV[key]
      (v.nil? || v.empty?) ? fallback : v
    end

    # Built lazily on first use so Puma workers forked after load each get
    # their own client (never shared across fork).
    def s3_client
      @s3_client ||= Aws::S3::Client.new(
        endpoint: env_or("S3_ENDPOINT", "http://bench-s3:9000"),
        region: env_or("S3_REGION", "us-east-1"),
        access_key_id: env_or("S3_ACCESS_KEY", "minioadmin"),
        secret_access_key: env_or("S3_SECRET_KEY", "minioadmin"),
        force_path_style: true,
        stub_responses: false
      )
    end

    def s3_bucket
      @s3_bucket ||= env_or("S3_BUCKET", "bench")
    end

    # Writes the 256 KiB static fixture if it is missing.
    def ensure_static_file
      return if File.exist?(STATIC_PATH)

      buf = String.new(encoding: Encoding::BINARY)
      STATIC_SIZE.times { |i| buf << ((i * 31 + 7) & 0xFF) }
      FileUtils.mkdir_p(File.dirname(STATIC_PATH))
      File.binwrite(STATIC_PATH, buf)
    end

    def ensure_upload_dir
      return if @upload_dir_ready

      FileUtils.mkdir_p(UPLOAD_DIR)
      @upload_dir_ready = true
    end
  end

  # POST /upload: two multipart file parts -> slot files (truncate to the
  # written length, no fsync). Mirrors Go upload()/Dart handleUpload.
  def handle_upload
    slot = state.next_upload_slot(UPLOAD_SLOTS)
    MediaHandlers.ensure_upload_dir
    file_index = 0
    total_bytes = 0
    params.each_value do |value|
      next unless value.is_a?(Hash) && value[:tempfile]

      tf = value[:tempfile]
      tf.rewind
      data = tf.read || String.new
      begin
        if file_index < 2
          # File.binwrite truncates at the written length; no fsync.
          File.binwrite(File.join(UPLOAD_DIR, "#{slot}-file#{file_index + 1}.bin"), data)
        end
      rescue StandardError
        return error_json(500, "io error")
      end
      file_index += 1
      total_bytes += data.bytesize
    end
    return error_json(400, "bad request") if file_index.zero?

    json_body({ ok: true, files: file_index, bytes: total_bytes })
  end

  # POST /media: raw body (capped at 4 MiB like Go) -> S3 PUT + DB row.
  def handle_create_media
    request.body.rewind
    body_data = request.body.read(MEDIA_BODY_LIMIT) || String.new
    body_data = body_data.b
    key = "media-#{Process.pid}-#{state.instance_nonce}-#{state.next_media_counter}.bin"
    begin
      MediaHandlers.s3_client.put_object(bucket: MediaHandlers.s3_bucket, key: key, body: body_data)
    rescue StandardError
      return error_json(500, "s3 error")
    end
    begin
      state.with_pg do |conn|
        conn.exec_params("INSERT INTO media(object_key, bytes) VALUES ($1, $2)", [key, body_data.bytesize])
      end
    rescue StandardError
      return error_json(500, "db error")
    end
    json_body({ ok: true, bytes: body_data.bytesize })
  end

  # GET /media/read: stream the fixture object bytes/262144 B.
  def handle_read_media
    begin
      resp = MediaHandlers.s3_client.get_object(bucket: MediaHandlers.s3_bucket, key: "media-fixture.bin")
      data = resp.body.read
    rescue StandardError
      return error_json(500, "s3 error")
    end
    status 200
    content_type "application/octet-stream"
    data || String.new
  end

  # GET /static.bin: stream the fixture from disk on every request.
  def handle_static_file
    MediaHandlers.ensure_static_file
    return error_json(500, "static unavailable") unless File.exist?(STATIC_PATH)

    send_file STATIC_PATH, type: "application/octet-stream"
  end
end
