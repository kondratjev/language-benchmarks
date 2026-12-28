defmodule Bench.Text do
  import Bitwise

  @json_iters 100_000
  @regex_iters 100_000
  @msgpack_iters 200_000
  @base64_bytes 65_536
  @base64_iters 200
  @html_bytes 65_536
  @html_iters 1000
  @url_iters 2000

  @url_targets [
    "https://api.example.com:8443/api/v1/links/code-0001?page=2&limit=50&sort=clicks&filter=active",
    "https://api.example.com:8443/api/v1/search?q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
    "https://api.example.com:8443/api/v1/items/42?user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Fa%3D1",
    "https://api.example.com:8443/api/v1/report?from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
    "https://api.example.com:8443/api/v1/form?name=John+Doe&city=Saint+Petersburg&note=hello%20world&tags=alpha&flag=b",
    "https://api.example.com:8443/api/v1/notes?q=%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82+%D0%BC%D0%B8%D1%80&pair=%F0%9F%9A%80%2B1",
    "https://api.example.com:8443/api/v1/encode?q=%E2%82%AC100&callback=cb_42&mode=fast",
    "https://api.example.com:8443/api/v1/list?ids=1%2C2%2C3%2C4%2C5&offset=100&limit=25&fields=id%2Cname%2Cscore",
  ]
  @form_bodies [
    "page=2&limit=50&sort=clicks&filter=active",
    "q=hello+world&lang=ru&tags=go%2Crust%2Czig&empty=",
    "user=alice%40example.com&token=abc123%2Bxyz&redirect=https%3A%2F%2Fexample.com%2Fpath%3Ffoo%3Dbar",
    "from=2026-01-01&to=2026-12-31&group=day&metrics=rps%2Cp99%2Cmemory",
  ]
  @html_pattern <<97, 98, 60, 38, 62, 34, 39, 32, 10, 208, 159, 209, 128, 208, 184, 208, 178, 208, 181, 209, 130, 240, 159, 154, 128, 32, 32, 32, 32, 32, 32, 32>>
  @payload ~s({"id":12345,"name":"benchmark-user","active":true,"score":98.5,"tags":["alpha","beta","gamma"],"meta":{"region":"eu-west-1","level":7,"notes":["one","two","three"]},"values":[1,2,3,4,5,6,7,8,9,10]})
  @json_schema_doc ~s({"type":"object","required":["id","name","score","tags","child"],"properties":{"id":{"type":"integer","minimum":0},"name":{"type":"string","pattern":"^[a-z][a-z0-9_-]*$"},"score":{"type":"number","minimum":0,"maximum":100},"tags":{"type":"array","items":{"type":"string"},"minItems":1},"child":{"type":"object","required":["flag"],"properties":{"flag":{"type":"boolean"}}},"note":{"type":"string"}},"additionalProperties":false})
  @regex_inputs [
    "alice@example.com",
    "bob.smith+tag@sub.example.co.uk",
    "not-an-email",
    "user@localhost",
    "USER@EXAMPLE.COM",
    "a@b.cd",
    "a@b.c",
    "first.last@domain.io",
    "first..last@domain.io",
    "user@domain..com",
    "user@-domain.com",
    "test_123@example.org",
    "test@sub-domain.example.com",
    " space@example.com",
    "user@example.com ",
    "plainaddress"
  ]

  def regex_bench do
    re = ~r/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/

    Enum.reduce(1..@regex_iters, 0, fn _, acc ->
      Enum.reduce(@regex_inputs, acc, fn s, a ->
        if Regex.match?(re, s), do: a + 1, else: a
      end)
    end)
  end

  def json_bench do
    Enum.reduce(1..@json_iters, 0, fn _, acc ->
      v = JSON.decode!(@payload)
      s = JSON.encode!(v)
      acc + byte_size(s) + v["meta"]["level"]
    end)
  end

  def msgpack_bench do
    seed = Msgpax.pack!(mp_payload(), iodata: false)

    Enum.reduce(1..@msgpack_iters, 0, fn _, acc ->
      v = Msgpax.unpack!(seed)
      b = Msgpax.pack!(v, iodata: false)
      values_sum = Enum.reduce(v["values"], 0, fn x, a -> a + x end)
      acc + byte_size(b) + v["id"] + v["meta"]["level"] + values_sum
    end)
  end

  defp mp_payload do
    %{
      "id" => 12_345,
      "name" => "benchmark-user",
      "active" => true,
      "score" => 98.5,
      "tags" => ["alpha", "beta", "gamma"],
      "meta" => %{"region" => "eu-west-1", "level" => 7, "notes" => ["one", "two", "three"]},
      "values" => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    }
  end

  def base64_buf do
    for i <- 0..(@base64_bytes - 1), into: <<>> do
      <<band(i * 31 + 7, 255)>>
    end
  end

  def base64_bench(buf) do
    Enum.reduce(1..@base64_iters, 0, fn _, acc ->
      enc = Base.encode64(buf)
      dec = Base.decode64!(enc)
      true = byte_size(dec) == byte_size(buf)
      true = :binary.first(dec) == :binary.first(buf)
      true = :binary.last(dec) == :binary.last(buf)

      acc + byte_size(enc) + :binary.first(enc) + :binary.last(enc) +
        :binary.first(dec) + :binary.last(dec)
    end)
  end

  def html_input, do: :binary.copy(@html_pattern, div(@html_bytes, 32))

  def html_bench(input) do
    Enum.reduce(1..@html_iters, <<>>, fn _, _ ->
      true = String.valid?(input)

      for <<b <- input>>, into: <<>> do
        case b do
          38 -> "&amp;"
          60 -> "&lt;"
          62 -> "&gt;"
          34 -> "&quot;"
          39 -> "&#39;"
          _ -> <<b>>
        end
      end
    end)
  end

  def url_bench do
    Enum.reduce(1..@url_iters, 0, fn _, acc ->
      acc1 =
        Enum.reduce(@url_targets, acc, fn target, a ->
          u = URI.parse(target)

          a =
            a + byte_size(u.scheme || "") + byte_size(u.host || "") + (u.port || 0) +
              byte_size(u.path || "")

          query_score(u.query || "", a)
        end)

      Enum.reduce(@form_bodies, acc1, fn form, a -> query_score(form, a) end)
    end)
  end

  defp query_score("", acc), do: acc

  defp query_score(query, acc) do
    query
    |> URI.query_decoder()
    |> Enum.reduce(acc, fn {k, v}, a -> a + byte_size(k) + byte_size(v) end)
  end

  def datetime_bench do
    Enum.reduce(0..9999, 0, fn i, acc ->
      epoch = 1_700_000_000 + i * 10_007

      s =
        epoch
        |> DateTime.from_unix!()
        |> Calendar.strftime("%Y-%m-%dT%H:%M:%SZ")

      {:ok, t, _utc_offset} = DateTime.from_iso8601(s)
      acc + DateTime.to_unix(t, :second)
    end)
  end

  def jsonschema_bench do
    schema =
      @json_schema_doc
      |> JSON.decode!()
      |> ExJsonSchema.Schema.resolve()

    Enum.reduce(0..1999, 0, fn i, valid ->
      name = "user-#{i}"
      score = rem(i, 101)
      tags = ["t#{rem(i, 7)}"]
      child = %{"flag" => rem(i, 2) == 0}

      {name, score, tags, child, omit_tags?} =
        case rem(i, 5) do
          1 -> {name, 150, tags, child, false}
          2 -> {"BAD NAME", score, tags, child, false}
          3 -> {name, score, tags, child, true}
          4 -> {name, score, tags, %{"flag" => "yes"}, false}
          _ -> {name, score, tags, child, false}
        end

      doc = %{"id" => i, "name" => name, "score" => score, "child" => child}
      doc = if omit_tags?, do: doc, else: Map.put(doc, "tags", tags)

      case ExJsonSchema.Validator.validate(schema, doc) do
        :ok -> valid + 1
        _ -> valid
      end
    end)
  end

  def ndjson_bench(path) do
    {matched, id_sum, lat_sum} =
      path
      |> File.stream!([], :line)
      |> Enum.reduce({0, 0, 0}, fn line, {m, ids, lats} ->
        line = String.trim_trailing(line)

        if line == "" do
          {m, ids, lats}
        else
          ev = JSON.decode!(line)

          if ev["ok"] == true and ev["status"] < 500 do
            {m + 1, ids + ev["id"], lats + round(ev["latency_ms"] * 100)}
          else
            {m, ids, lats}
          end
        end
      end)

    "#{matched}:#{id_sum}:#{lat_sum}"
  end
end
