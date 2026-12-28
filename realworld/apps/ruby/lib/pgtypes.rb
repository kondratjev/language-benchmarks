require "json"
require "pg"

module PgTypesHandlers
  PG_TYPES_SQL = <<~SQL
    SELECT i::smallint, i::integer, (1234567890123)::bigint + i,
        (12345.670)::numeric(14,3), 1.5::real, -0.125::double precision, true,
        'txt-' || i::text, ('vc-' || i::text)::varchar(20), 'ab'::char(8),
        'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'::uuid,
        date '2024-02-29', timestamp '2024-02-29 12:34:56.789',
        timestamptz '2024-02-29 12:34:56.789+00',
        '{"k":1,"arr":[1,2],"s":"é"}'::jsonb,
        ARRAY[1,-2,i]::integer[], ARRAY['a','b,c','d"e']::text[],
        '\\xdeadbeef'::bytea
    FROM generate_series(1, $1) AS i
  SQL

  def handle_pg_types
    rows_out = nil
    begin
      state.with_pg do |conn|
        res = conn.exec_params(PG_TYPES_SQL, ["50"])
        rows_out = res.values.map { |r| pg_types_row_json(r) }
      end
    rescue PG::Error, JSON::ParserError, TypeError, ArgumentError
      return error_json(500, "db error")
    end
    status 200
    content_type :json
    "[#{rows_out.join(',')}]\n"
  end

  private

  def pg_types_row_json(r)
    i2 = r[0].to_i
    i4 = r[1].to_i
    i8 = r[2].to_i
    num = pg_raw_number(r[3], scale: 3)
    f4 = pg_raw_number(r[4])
    f8 = pg_raw_number(r[5])
    b = pg_bool(r[6])
    txt = r[7].to_s
    vc = r[8].to_s
    bp = r[9].to_s
    uu = r[10].to_s.downcase
    d = pg_date(r[11])
    ts = pg_timestamp(r[12])
    tstz = pg_timestamptz(r[13])
    js = pg_compact_json(r[14])
    ia = pg_int_array(r[15])
    ta = pg_text_array(r[16])
    by = pg_bytea(r[17])

    "{\"i2\":#{i2},\"i4\":#{i4},\"i8\":#{i8},\"num\":#{num},\"f4\":#{f4},\"f8\":#{f8}," \
      "\"b\":#{b},\"txt\":#{JSON.generate(txt)},\"vc\":#{JSON.generate(vc)}," \
      "\"bp\":#{JSON.generate(bp)},\"uu\":#{JSON.generate(uu)},\"d\":#{JSON.generate(d)}," \
      "\"ts\":#{JSON.generate(ts)},\"tstz\":#{JSON.generate(tstz)},\"js\":#{js}," \
      "\"ia\":[#{ia.join(',')}],\"ta\":[#{ta.map { |s| JSON.generate(s) }.join(',')}]," \
      "\"by\":#{JSON.generate(by)}}"
  end

  # Numeric columns arrive as text; preserve them verbatim (keeps 12345.670).
  def pg_raw_number(v, scale: nil)
    case v
    when String then v.strip
    when Integer then v.to_s
    when Float then JSON.generate(v)
    else
      s = v.to_s
      scale ? format("%.#{scale}f", v) : s
    end
  rescue ArgumentError
    v.to_s
  end

  def pg_bool(v)
    return "true" if v == true || v == "t" || v == "true" || v == "1"
    return "false" if v == false || v == "f" || v == "false" || v == "0"

    JSON.generate(v) == "true" ? "true" : "false"
  end

  def pg_date(v)
    return v.strftime("%Y-%m-%d") if !v.is_a?(String) && v.respond_to?(:strftime)

    v.to_s[0, 10]
  end

  def pg_timestamp(v)
    return pg_format_ts(v, utc: false) if !v.is_a?(String) && v.respond_to?(:strftime)

    s = v.to_s
    pg_normalize_ts_string(s)
  end

  def pg_timestamptz(v)
    return pg_format_ts(v, utc: true) if !v.is_a?(String) && v.respond_to?(:strftime)

    s = v.to_s.strip
    # "2024-02-29 12:34:56.789+00" -> "2024-02-29T12:34:56.789Z"
    m = s.match(/\A(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)(?:[+-]\d{2}(?::?\d{2})?(?::?\d{2})?)?\z/)
    return "#{m[1]}T#{pg_pad_frac(m[2])}Z" if m

    pg_normalize_ts_string(s) + "Z"
  end

  def pg_normalize_ts_string(s)
    m = s.strip.match(/\A(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)/)
    return s unless m

    "#{m[1]}T#{pg_pad_frac(m[2])}"
  end

  def pg_pad_frac(time_part)
    return "#{time_part}.000" unless time_part.include?(".")

    base, frac = time_part.split(".", 2)
    "#{base}.#{frac.ljust(3, '0')[0, 3]}"
  end

  def pg_format_ts(v, utc:)
    t = v
    if utc
      t = v.respond_to?(:getutc) ? v.getutc : (v.respond_to?(:new_offset) ? v.new_offset(0) : v)
    end
    "#{t.strftime('%Y-%m-%dT%H:%M:%S')}.#{format('%03d', t.usec / 1000)}#{'Z' if utc}"
  end

  def pg_compact_json(v)
    case v
    when String
      JSON.generate(JSON.parse(v))
    else
      JSON.generate(v)
    end
  end

  def pg_int_array(v)
    return v.map { |x| x.to_i } if v.is_a?(Array)

    s = v.to_s.strip
    return [] if s == "{}" || s.empty?

    inner = s.start_with?("{") ? s[1...-1] : s
    return [] if inner.empty?

    inner.split(",").map { |x| x.strip.to_i }
  end

  def pg_text_array(v)
    return v.map { |x| x.to_s } if v.is_a?(Array)

    s = v.to_s.strip
    return [] if s == "{}" || s.empty?

    inner = s.start_with?("{") ? s[1...-1] : s
    pg_parse_array_literal(inner)
  end

  # Parse PG text[] literal body (without braces), honoring quoted elements
  # and backslash escapes (\" and \\).
  def pg_parse_array_literal(inner)
    out = []
    i = 0
    n = inner.length
    while i < n
      if inner[i] == '"'
        i += 1
        buf = +""
        while i < n
          ch = inner[i]
          if ch == "\\" && i + 1 < n
            buf << inner[i + 1]
            i += 2
          elsif ch == '"'
            i += 1
            break
          else
            buf << ch
            i += 1
          end
        end
        out << buf
        i += 1 if i < n && inner[i] == ","
      else
        j = inner.index(",", i) || n
        out << inner[i...j]
        i = j + 1
      end
    end
    out
  end

  def pg_bytea(v)
    return v.to_s if v.is_a?(String) && v.start_with?('\x')

    bytes = v.is_a?(String) ? v.b : v.to_s.b
    "\\x#{bytes.unpack1('H*')}"
  end
end
