# require "csv" would resolve to this file if lib/ is on $LOAD_PATH, so
# scrub this dir from the load path while loading the stdlib csv gem.
unless defined?(::CSV)
  saved_load_path = $LOAD_PATH.dup
  $LOAD_PATH.reject! { |p| File.expand_path(File.join(p, "csv.rb")) == File.expand_path(__FILE__) }
  require "csv"
  $LOAD_PATH.replace(saved_load_path)
end

# CSV import/export, mirroring Go csv.go / Dart csv.dart exactly.
module CsvHandlers
  # POST /csv-import: multipart file part "file" -> validate -> bulk insert
  # csv_items in batches of 1000, ON CONFLICT (id) DO NOTHING.
  def handle_csv_import
    file_part = params["file"] || params[:file]
    unless file_part.is_a?(Hash) && file_part[:tempfile]
      return error_json(400, "bad request")
    end

    tf = file_part[:tempfile]
    tf.rewind
    text = tf.read || String.new
    begin
      rows = CSV.parse(text)
    rescue StandardError
      return error_json(400, "bad csv")
    end
    return error_json(400, "bad request") if rows.empty?

    hdr = rows[0]
    unless hdr.length == 4 && hdr[0] == "id" && hdr[1] == "name" && hdr[2] == "quote" && hdr[3] == "note"
      return error_json(400, "bad header")
    end

    checksum = 0
    data_rows = []
    rows[1..].each do |rec|
      return error_json(400, "bad row") if rec.length != 4
      return error_json(400, "bad row") unless rec[0].is_a?(String) && rec[0].match?(/\A-?\d+\z/)

      id = rec[0].to_i
      checksum += id
      data_rows << [id, rec[1] || "", rec[2] || "", rec[3] || ""]
    end

    begin
      state.with_pg do |conn|
        data_rows.each_slice(1000) do |batch|
          values = []
          values_params = []
          batch.each do |r|
            base = values_params.length
            values << "($#{base + 1},$#{base + 2},$#{base + 3},$#{base + 4})"
            values_params.concat(r)
          end
          conn.exec_params(
            "INSERT INTO csv_items(id, name, quote, note) VALUES #{values.join(',')} ON CONFLICT (id) DO NOTHING",
            values_params
          )
        end
      end
    rescue StandardError
      return error_json(500, "db error")
    end

    json_body({ rows: data_rows.length, checksum: checksum })
  end

  # GET /csv-export: rows i=1..10000 exactly like Go csvRow/csvField.
  def handle_csv_export
    out = CSV.generate(row_sep: "\r\n") do |csv|
      csv << %w[id name quote note]
      (1..10_000).each do |i|
        quote =
          if (i % 997).zero?
            'he said "hi, there"'
          elsif (i % 991).zero?
            "line1\nline2"
          else
            "quote-#{i}"
          end
        note = (i % 991).zero? ? "multi,part" : "note-#{i}"
        csv << [i, "user-#{i}", quote, note]
      end
    end
    status 200
    content_type "text/csv; charset=utf-8"
    out
  end
end
