require "securerandom"
require "connection_pool"
require "pg"
require "redis"

# Per-process application state. Puma cluster forks workers after the app is
# loaded, so pools must be created lazily on first use inside each worker
# process (never shared across fork).
class AppState
  class << self
    def current
      @current ||= new
    end
  end

  attr_reader :instance_nonce
  attr_accessor :link_counter, :upload_counter, :media_counter

  def initialize
    @instance_nonce = SecureRandom.hex(3)
    @link_counter = 0
    @upload_counter = 0
    @media_counter = 0
    @counter_mutex = Mutex.new
    @upload_mutex = Mutex.new
  end

  def next_link_counter
    @counter_mutex.synchronize { @link_counter += 1 }
  end

  def next_media_counter
    @counter_mutex.synchronize { @media_counter += 1 }
  end

  def next_upload_slot(slots)
    @upload_mutex.synchronize { s = @upload_counter; @upload_counter += 1; s % slots }
  end

  # postgres://bench:bench@bench-pg:5432/bench?sslmode=disable (libpq URL,
  # sslmode param honored by libpq).
  def pg_pool
    @pg_pool ||= ConnectionPool.new(size: 10, timeout: 5) do
      url = ENV["DATABASE_URL"] || "postgres://bench:bench@bench-pg:5432/bench"
      PG.connect(url)
    end
  end

  def pg
    pg_pool.checkout
  end

  def with_pg
    pg_pool.with { |conn| yield conn }
  end

  def redis_pool
    @redis_pool ||= ConnectionPool.new(size: 10, timeout: 5) do
      url = ENV["REDIS_URL"] || "redis://bench-redis:6379"
      Redis.new(url: url)
    end
  end

  def with_redis
    redis_pool.with { |r| yield r }
  end
end
