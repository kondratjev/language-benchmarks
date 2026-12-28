require "set"
require "redis"
require "websocket/driver"

# WebSocket handlers via Rack hijack + websocket-driver.
#
# Driver mechanics (from websocket-driver 0.9.2 source): the driver writes
# complete frames itself via socket.write(...) -- Hybi#send_frame packs the
# frame and calls @socket.write, and Driver#start writes the 101 handshake
# response the same way. There is no buffering/flush API to call. The socket
# object must respond to env (the Rack env), url, and write(string).
# Driver.server(socket) is the bare-TCP entry point that re-parses a raw HTTP
# request; for an already-parsed Rack env the documented entry point is
# Driver.rack(socket).
module WsHandlers
  # Socket adapter handed to websocket-driver: env/url for the handshake,
  # write forwards frames to the hijacked IO. The per-connection mutex keeps
  # frames from the writer thread and broadcast deliveries from interleaving.
  class WsSocket
    attr_reader :env, :url

    def initialize(env, io)
      @env = env
      @io = io
      scheme = env["rack.url_scheme"] == "https" ? "wss:" : "ws:"
      @url = scheme + "//" + env["HTTP_HOST"].to_s + env["REQUEST_URI"].to_s
      @write_mutex = Mutex.new
    end

    def write(data)
      @write_mutex.synchronize { @io.write(data) }
    end
  end

  BROADCAST_CHANNEL = "bench:ws-broadcast"
  BROADCAST_REGISTRY = Set.new
  BROADCAST_MUTEX = Mutex.new
  SUBSCRIBER_MUTEX = Mutex.new

  class << self
    attr_accessor :broadcast_subscriber_started

    def broadcast_register(driver)
      BROADCAST_MUTEX.synchronize { BROADCAST_REGISTRY << driver }
    end

    def broadcast_unregister(driver)
      BROADCAST_MUTEX.synchronize { BROADCAST_REGISTRY.delete(driver) }
    end

    def broadcast_deliver(message)
      drivers = BROADCAST_MUTEX.synchronize { BROADCAST_REGISTRY.to_a }
      drivers.each do |driver|
        begin
          driver.text(message)
        rescue IOError, Errno::EPIPE, Errno::ECONNRESET, RuntimeError
          broadcast_unregister(driver)
        end
      end
    end

    # Lazily starts (once per process) the Redis subscriber bridging the
    # other Puma worker. Own-process messages already reach local sockets
    # directly, so envelopes prefixed with our nonce are skipped.
    def broadcast_ensure_subscriber(nonce)
      SUBSCRIBER_MUTEX.synchronize do
        return if broadcast_subscriber_started

        self.broadcast_subscriber_started = true
      end
      Thread.new do
        loop do
          begin
            url = ENV["REDIS_URL"] || "redis://bench-redis:6379"
            Redis.new(url: url).subscribe(BROADCAST_CHANNEL) do |on|
              on.message do |_channel, message|
                prefix, payload = message.split("\n", 2)
                next if payload.nil? || prefix == nonce

                broadcast_deliver(payload)
              end
            end
          rescue StandardError
            sleep 0.5
          end
        end
      end
    end
  end

  # Mirrors Go wsEvents: send {"tick":N} every 250ms from tick 0, ignore
  # incoming messages, stop when the client closes.
  def handle_ws_ticks
    env = request.env
    return ws_upgrade_rejected unless WebSocket::Driver.websocket?(env)

    stopped = false
    on_close = ->(_e) { stopped = true }
    driver, io, reader = ws_hijack(env, nil, on_close)
    return nil if driver.nil?

    tick = 0
    begin
      until stopped
        break unless driver.text("{\"tick\":#{tick}}")

        tick += 1
        sleep 0.25
      end
    rescue IOError, Errno::EPIPE, Errno::ECONNRESET
      nil
    ensure
      ws_finish(io, reader)
    end
    nil
  end

  # Mirrors Go wsBroadcast local fan-out, plus a Redis bridge so sockets on
  # the other Puma worker (separate process, separate registry) also receive
  # every message. Envelope: "<nonce>\n<message>".
  def handle_ws_broadcast
    env = request.env
    return ws_upgrade_rejected unless WebSocket::Driver.websocket?(env)

    WsHandlers.broadcast_ensure_subscriber(state.instance_nonce)
    published_state = state
    on_message = lambda do |message|
      WsHandlers.broadcast_deliver(message)
      begin
        published_state.with_redis do |redis|
          redis.publish(BROADCAST_CHANNEL, "#{published_state.instance_nonce}\n#{message}")
        end
      rescue StandardError
        nil
      end
    end
    on_ready = ->(d) { WsHandlers.broadcast_register(d) }
    driver, io, reader = ws_hijack(env, on_message, ->(_e) {}, on_ready)
    return nil if driver.nil?

    begin
      reader.join
    ensure
      WsHandlers.broadcast_unregister(driver)
      ws_finish(io, reader)
    end
    nil
  end

  private

  def ws_upgrade_rejected
    status 400
    content_type :json
    '{"error":"bad request"}'
  end

  # Hijacks the connection, starts the driver, and spawns the reader thread
  # feeding incoming bytes to driver.parse. The message handler runs on the
  # reader thread; close/EOF invoke on_close. Returns [driver, io, reader],
  # or [nil, nil, nil] if hijack/handshake is unavailable (the connection has
  # been hijacked and the response is ignored by the server after this).
  def ws_hijack(env, on_message, on_close, on_ready = nil)
    hijack = env["rack.hijack"]
    return [nil, nil, nil] if hijack.nil?

    hijacked = hijack.call
    io = env["rack.hijack_io"] || hijacked
    return [nil, nil, nil] if io.nil?

    driver = WebSocket::Driver.rack(WsSocket.new(env, io))
    driver.on(:message) { |e| on_message.call(e.data) if on_message }
    driver.on(:close) { |e| on_close.call(e) }
    driver.on(:error) { |e| on_close.call(e) }

    unless driver.start
      ws_finish(io, nil)
      return [nil, nil, nil]
    end
    # Register (broadcast) before the reader thread can fire on_message.
    on_ready&.call(driver)

    reader = Thread.new do
      begin
        loop { driver.parse(io.readpartial(16 * 1024)) }
      rescue EOFError, IOError, Errno::ECONNRESET, Errno::EPIPE
        on_close.call(true)
      end
    end
    [driver, io, reader]
  end

  def ws_finish(io, reader)
    reader&.kill
    begin
      io&.close
    rescue IOError, Errno::EPIPE, Errno::ECONNRESET
      nil
    end
  end
end
