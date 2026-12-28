require "json"
require "pg"

module RangeHandlers
  def handle_range
    start = 1
    raw_start = params["start"]
    unless raw_start.nil? || raw_start == ""
      begin
        start = Integer(raw_start)
      rescue ArgumentError, TypeError
        start = 1
      end
    end
    length = 20
    raw_len = params["len"]
    unless raw_len.nil? || raw_len == ""
      begin
        length = Integer(raw_len)
      rescue ArgumentError, TypeError
        length = 20
      end
    end
    start = 1 if start < 1
    length = 1 if length < 1
    length = 100 if length > 100

    items = nil
    begin
      state.with_pg do |conn|
        res = conn.exec_params(
          "SELECT id, code, url FROM links WHERE id >= $1 ORDER BY id LIMIT $2",
          [start.to_s, length.to_s]
        )
        items = res.values.map do |r|
          { "id" => r[0].to_i, "code" => r[1], "url" => r[2] }
        end
      end
    rescue PG::Error
      return error_json(500, "db error")
    end
    json_body(items)
  end
end
