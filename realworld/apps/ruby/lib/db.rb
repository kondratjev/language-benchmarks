require "json"
require "pg"

module DbHandlers
  class DbMissingRow < StandardError; end
  class DbInsufficient < StandardError; end

  def handle_get_link
    code = params["code"]
    row = nil
    begin
      state.with_pg do |conn|
        res = conn.exec_params("SELECT code, url FROM links WHERE code = $1", [code.to_s])
        row = res.values[0]
      end
    rescue PG::Error
      return error_json(500, "db error")
    end
    return error_json(404, "not found") if row.nil?

    json_body({ "code" => row[0], "url" => row[1] })
  end

  def handle_create_link
    req = db_parse_json_body
    url = req && req["url"]
    return error_json(400, "bad request") unless url.is_a?(String) && !url.empty?

    code = "gen-#{state.instance_nonce}-#{state.next_link_counter}"
    begin
      state.with_pg do |conn|
        conn.exec_params("INSERT INTO links(code, url) VALUES ($1, $2)", [code, url])
      end
    rescue PG::Error
      return error_json(500, "db error")
    end
    status 200
    content_type :json
    '{"ok":true}'
  end

  def handle_top_links
    items = nil
    begin
      state.with_pg do |conn|
        res = conn.exec_params(
          "SELECT l.id, l.code, l.url, s.clicks, s.updated_at FROM links l JOIN link_stats s ON s.link_id = l.id ORDER BY s.clicks DESC, l.id ASC LIMIT 100",
          []
        )
        items = res.values.map do |r|
          {
            "id" => r[0].to_i,
            "code" => r[1],
            "url" => r[2],
            "clicks" => r[3].to_i,
            "updated_at" => r[4].to_i
          }
        end
      end
    rescue PG::Error
      return error_json(500, "db error")
    end
    json_body(items)
  end

  def handle_batch_write
    req = db_parse_json_body
    count = req && req["count"]
    return error_json(400, "bad request") unless count.is_a?(Integer) && count >= 1 && count <= 100

    placeholders = Array.new(count) { |i| "($#{2 * i + 1},$#{2 * i + 2})" }.join(",")
    sql = "INSERT INTO batch_items(n, payload) VALUES #{placeholders}"
    args = []
    count.times do |i|
      args << i.to_s << "batch-#{i}-#{'x' * 32}"
    end
    begin
      state.with_pg do |conn|
        conn.exec_params(sql, args)
      end
    rescue PG::Error
      return error_json(500, "db error")
    end
    status 200
    content_type :json
    "{\"ok\":true,\"rows\":#{count}}"
  end

  def handle_queries
    count = 20
    raw = params["count"]
    unless raw.nil? || raw == ""
      begin
        count = Integer(raw)
      rescue ArgumentError, TypeError
        count = 20
      end
    end
    count = 1 if count < 1
    count = 100 if count > 100

    sum = 0
    begin
      state.with_pg do |conn|
        (1..count).each do |i|
          res = conn.exec_params("SELECT url FROM links WHERE code = $1", [format("code-%04d", i)])
          row = res.values[0]
          raise DbMissingRow if row.nil?

          sum += row[0].to_s.bytesize
        end
      end
    rescue PG::Error, DbMissingRow
      return error_json(500, "db error")
    end
    json_body({ "count" => count, "sum" => sum })
  end

  def handle_transfer
    req = db_parse_json_body
    from = req && req["from"]
    to = req && req["to"]
    amount = req && req["amount"]
    unless from.is_a?(Integer) && to.is_a?(Integer) && amount.is_a?(Integer) &&
           from >= 1 && from <= 10 && to >= 1 && to <= 10 &&
           from != to && amount > 0
      return error_json(400, "bad request")
    end

    a_id, b_id = from < to ? [from, to] : [to, from]
    outcome = nil
    begin
      state.with_pg do |conn|
        conn.transaction do
          res_a = conn.exec_params("SELECT balance FROM accounts WHERE id = $1 FOR UPDATE", [a_id.to_s])
          row_a = res_a.values[0]
          raise DbMissingRow if row_a.nil?

          res_b = conn.exec_params("SELECT balance FROM accounts WHERE id = $1 FOR UPDATE", [b_id.to_s])
          row_b = res_b.values[0]
          raise DbMissingRow if row_b.nil?

          bal_from = (from == a_id ? row_a[0].to_i : row_b[0].to_i)
          raise DbInsufficient if bal_from < amount

          conn.exec_params("UPDATE accounts SET balance = balance - $1 WHERE id = $2", [amount.to_s, from.to_s])
          conn.exec_params("UPDATE accounts SET balance = balance + $1 WHERE id = $2", [amount.to_s, to.to_s])
          outcome = :ok
        end
      end
    rescue DbInsufficient
      return error_json(400, "insufficient")
    rescue PG::Error, DbMissingRow
      return error_json(500, "db error")
    end
    return error_json(500, "db error") unless outcome == :ok

    status 200
    content_type :json
    '{"ok":true}'
  end

  def handle_fortunes
    items = [[0, "Additional fortune added at request time."]]
    begin
      state.with_pg do |conn|
        res = conn.exec_params("SELECT id, message FROM fortunes", [])
        res.values.each { |r| items << [r[0].to_i, r[1].to_s] }
      end
    rescue PG::Error
      return error_json(500, "db error")
    end
    items.sort_by! { |_, msg| msg.b }
    body = +"<!DOCTYPE html><html><head><title>Fortunes</title></head><body><table><tr><th>id</th><th>message</th></tr>"
    items.each do |id, msg|
      body << "<tr><td>#{id}</td><td>#{db_html_escape(msg)}</td></tr>"
    end
    body << "</table></body></html>"
    status 200
    headers "Content-Type" => "text/html; charset=utf-8"
    body
  end

  private

  def db_parse_json_body
    io = request.body
    return nil if io.nil?

    io.rewind if io.respond_to?(:rewind)
    raw = io.read
    return nil if raw.nil? || raw.empty?

    parsed = JSON.parse(raw)
    parsed.is_a?(Hash) ? parsed : nil
  rescue JSON::ParserError, TypeError, IOError
    nil
  end

  def db_html_escape(str)
    str.gsub("&", "&amp;").gsub("<", "&lt;").gsub(">", "&gt;").gsub('"', "&#34;").gsub("'", "&#39;")
  end
end
