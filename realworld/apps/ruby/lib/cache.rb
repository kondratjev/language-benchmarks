require "json"

# GET /cache/:code and GET /cache/stats (mirrors Go cache.go).
#
# Singleflight: in-process per Puma worker. A Mutex guards an inflight map
# code -> Flight(Mutex/ConditionVariable). The first thread for a code is
# the leader: it queries Postgres once, INCRs the shared Redis counter
# cache:stats:db_queries, and SETs cache:link:<code> with PX 100. Concurrent
# followers for the same code wait on the Flight's ConditionVariable and
# reuse the leader's url / error kind instead of querying. Flights are
# removed from the map when the leader finishes; a request arriving after
# completion first re-checks Redis (usually a PX hit) and, on a miss, sees
# the finished flight if it is still mapped or becomes a new leader.
module CacheHandlers
  class Flight
    attr_accessor :url, :error_kind

    def initialize
      @cv = ConditionVariable.new
      @done = false
    end

    def done?
      @done
    end

    # Caller must hold CacheHandlers::INFLIGHT_MUTEX.
    def wait(mutex)
      @cv.wait(mutex) until @done
    end

    # Caller must hold CacheHandlers::INFLIGHT_MUTEX.
    def finish!
      @done = true
      @cv.broadcast
    end
  end

  INFLIGHT = {}
  INFLIGHT_MUTEX = Mutex.new

  def handle_cache_link
    code = params["code"] || params[:code]
    key = "cache:link:#{code}"

    url = nil
    begin
      url = state.with_redis { |r| r.get(key) }
    rescue StandardError
      url = nil # Go falls through to the DB load on any Redis GET error
    end
    return json_body({ "code" => code, "url" => url }) if url

    flight = nil
    leader = false
    INFLIGHT_MUTEX.synchronize do
      flight = INFLIGHT[code]
      if flight.nil?
        flight = Flight.new
        INFLIGHT[code] = flight
        leader = true
      end
    end

    if leader
      begin
        db_url = nil
        error_kind = nil
        begin
          queried = false
          begin
            state.with_pg do |conn|
              queried = true
              res = conn.exec_params("SELECT url FROM links WHERE code = $1", [code])
              db_url = res.ntuples > 0 ? res.getvalue(0, 0) : nil
              error_kind = :not_found if db_url.nil?
            end
          rescue StandardError
            error_kind = :db_error
          end
          if queried
            begin
              state.with_redis { |r| r.incr("cache:stats:db_queries") }
            rescue StandardError
              nil # counter is best-effort; Go increments unconditionally
            end
          end
        rescue StandardError
          error_kind ||= :db_error
        end

        if db_url
          begin
            state.with_redis { |r| r.set(key, db_url, px: 100) }
          rescue StandardError
            nil
          end
          flight.url = db_url
        else
          flight.error_kind = error_kind || :db_error
        end
      ensure
        INFLIGHT_MUTEX.synchronize do
          INFLIGHT.delete(code) if INFLIGHT[code].equal?(flight)
          flight.finish!
        end
      end
    else
      INFLIGHT_MUTEX.synchronize { flight.wait(INFLIGHT_MUTEX) }
    end

    if flight.url
      json_body({ "code" => code, "url" => flight.url })
    elsif flight.error_kind == :not_found
      error_json(404, "not found")
    else
      error_json(500, "db error")
    end
  end

  def handle_cache_stats
    n = 0
    begin
      n = state.with_redis { |r| r.get("cache:stats:db_queries") }.to_i
    rescue StandardError
      n = 0
    end
    status 200
    content_type :json
    "{\"db_queries\":#{n}}" # Go writeRaw: no trailing newline
  end
end
