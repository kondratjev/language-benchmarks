require "sinatra/base"
require "json"

require_relative "app_state"
require_relative "db"
require_relative "pgtypes"
require_relative "range"
require_relative "cache"
require_relative "auth"
require_relative "compute"
require_relative "media"
require_relative "csv"
require_relative "qr"
require_relative "kdf"
require_relative "sse"
require_relative "ws"
require_relative "graphql"

# Handler modules live in lib/*.rb and are included into BenchApp; they use
# Sinatra instance context (params, request, halt, status...). Routes are
# registered centrally at the bottom of this file.
class BenchApp < Sinatra::Base
  include DbHandlers
  include PgTypesHandlers
  include RangeHandlers
  include CacheHandlers
  include AuthHandlers
  include ComputeHandlers
  include MediaHandlers
  include CsvHandlers
  include QrHandlers
  include KdfHandlers
  include SseHandlers
  include WsHandlers
  include GraphqlHandlers

  configure do
    disable :show_exceptions
    disable :raise_errors
    set :port, 8000
    # Bench containers are reached by service hostname (e.g. smoke-ruby);
    # Sinatra's default HostAuthorization only permits localhost/IPs.
    set :host_authorization, {permitted_hosts: []}
    MediaHandlers.ensure_static_file
  end

  helpers do
    def state
      AppState.current
    end

    def json_body(obj, status_code = 200)
      status status_code
      content_type :json
      body = JSON.generate(obj)
      body += "\n" if status_code == 200
      body
    end

    def error_json(status_code, msg)
      status status_code
      content_type :json
      "{\"error\":\"#{msg}\"}"
    end
  end

  get "/health" do
    content_type :json
    '{"ok":true}'
  end

  get "/links/:code" do
    handle_get_link
  end

  post "/links" do
    handle_create_link
  end

  get "/top-links" do
    handle_top_links
  end

  post "/batch-write" do
    handle_batch_write
  end

  get "/queries" do
    handle_queries
  end

  post "/transfer" do
    handle_transfer
  end

  get "/fortunes" do
    handle_fortunes
  end

  get "/pg-types" do
    handle_pg_types
  end

  get "/range" do
    handle_range
  end

  get "/cache/stats" do
    handle_cache_stats
  end

  get "/cache/:code" do
    handle_cache_link
  end

  get "/auth/token" do
    handle_auth_token
  end

  get "/auth" do
    handle_auth_verify
  end

  post "/parse" do
    handle_parse
  end

  get "/large-json" do
    handle_large_json
  end

  get "/nested" do
    handle_nested
  end

  get "/aggregate" do
    handle_aggregate
  end

  post "/hash" do
    handle_hash
  end

  get "/stream" do
    handle_stream_data
  end

  get "/delay" do
    handle_delay
  end

  post "/upload" do
    handle_upload
  end

  post "/media" do
    handle_create_media
  end

  get "/media/read" do
    handle_read_media
  end

  get "/static.bin" do
    handle_static_file
  end

  post "/csv-import" do
    handle_csv_import
  end

  get "/csv-export" do
    handle_csv_export
  end

  get "/qr" do
    handle_qr
  end

  post "/password" do
    handle_password
  end

  post "/argon2" do
    handle_argon2
  end

  get "/events" do
    handle_events
  end

  get "/ws" do
    handle_ws_ticks
  end

  get "/ws-broadcast" do
    handle_ws_broadcast
  end

  post "/graphql" do
    handle_graphql
  end

  error do
    status 500
    content_type :json
    '{"error":"internal error"}'
  end
end
