defmodule Bench.Qr do
  import Bitwise

  @n 25
  @payload "https://example.com/bench"
  @scale 12
  @border 4
  @dim (@n + @border * 2) * @scale
  @rb div(@dim + 7, 8)

  def png(payload \\ @payload) do
    mod = build_matrix(payload)
    raw = build_raw(mod)
    idat = deflate(raw)
    ihdr = <<@dim::32, @dim::32, 1, 0, 0, 0, 0>>

    <<0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, chunk("IHDR", ihdr)::binary,
      chunk("IDAT", idat)::binary, chunk("IEND", "")::binary>>
  end

  defp build_matrix(payload) do
    mod = :atomics.new(@n * @n, signed: false)
    func = :atomics.new(@n * @n, signed: false)

    sf = fn x, y, dark ->
      if x >= 0 and y >= 0 and x < @n and y < @n do
        i = y * @n + x + 1
        :atomics.put(mod, i, if(dark, do: 1, else: 0))
        :atomics.put(func, i, 1)
      end
    end

    finder = fn cx, cy ->
      for dy <- -4..4, dx <- -4..4 do
        dist = max(abs(dx), abs(dy))
        sf.(cx + dx, cy + dy, dist != 2 and dist != 4)
      end
    end

    alignment = fn cx, cy ->
      for dy <- -2..2, dx <- -2..2 do
        dist = max(abs(dx), abs(dy))
        sf.(cx + dx, cy + dy, dist != 1)
      end
    end

    format = fn ->
      rem0 = Enum.reduce(1..10, 0, fn _, r -> bxor(bsl(r, 1), bsr(r, 9) * 0x537) end)
      bits = bxor(bor(0, rem0), 0x5412)
      bit = fn i -> band(bsr(bits, i), 1) != 0 end

      for i <- 0..5, do: sf.(8, i, bit.(i))
      sf.(8, 7, bit.(6))
      sf.(8, 8, bit.(7))
      sf.(7, 8, bit.(8))
      for i <- 9..14, do: sf.(14 - i, 8, bit.(i))
      for i <- 0..7, do: sf.(24 - i, 8, bit.(i))
      for i <- 8..14, do: sf.(8, 25 - 15 + i, bit.(i))
      sf.(8, 25 - 8, true)
    end

    cws = codewords(payload)

    for i <- 0..24 do
      even = rem(i, 2) == 0
      sf.(6, i, even)
      sf.(i, 6, even)
    end

    finder.(3, 3)
    finder.(21, 3)
    finder.(3, 21)
    alignment.(18, 18)
    format.()

    bitstream = :erlang.list_to_binary(cws)

    idx =
      Enum.reduce([24, 22, 20, 18, 16, 14, 12, 10, 8, 5, 3, 1], 0, fn right, idx ->
        {idx2, _} =
          Enum.reduce(0..24, {idx, mod}, fn vert, {idx, mod} ->
            Enum.reduce(0..1, {idx, mod}, fn j, {idx, mod} ->
              x = right - j
              upward = band(right + 1, 2) == 0
              y = if upward, do: 24 - vert, else: vert
              pos = y * @n + x + 1

              if :atomics.get(func, pos) == 0 and idx < 352 do
                byte = :binary.at(bitstream, div(idx, 8))
                bit = band(bsr(byte, 7 - rem(idx, 8)), 1)
                :atomics.put(mod, pos, bit)
                {idx + 1, mod}
              else
                {idx, mod}
              end
            end)
          end)

        idx2
      end)

    _ = idx

    for y <- 0..24, x <- 0..24 do
      pos = y * @n + x + 1

      if :atomics.get(func, pos) == 0 and rem(x + y, 2) == 0 do
        :atomics.put(mod, pos, bxor(:atomics.get(mod, pos), 1))
      end
    end

    format.()
    mod
  end

  defp codewords(payload) do
    len = byte_size(payload)
    blen0 = 12 + len * 8
    term = min(4, max(0, 224 - blen0))
    blen1 = blen0 + term
    pad = rem(8 - rem(blen1, 8), 8)

    bits =
      for <<b <- payload>>, into: <<4::4, len::8>> do
        <<b::8>>
      end

    bits = <<bits::bitstring, 0::size(term + pad)>>
    dc = for <<b::8 <- bits>>, do: b

    pads = [0xEC, 0x11]

    dc =
      Enum.reduce(0..(28 - length(dc) - 1)//1, dc, fn k, acc ->
        if length(acc) < 28, do: acc ++ [Enum.at(pads, rem(k, 2))], else: acc
      end)

    dc ++ remainder(dc, divisor())
  end

  defp gf_mul(x, y) do
    Enum.reduce(7..0//-1, 0, fn i, z ->
      z2 = bxor(bsl(z, 1), bsr(z, 7) * 0x11D)
      if band(y, bsl(1, i)) != 0, do: bxor(z2, x), else: z2
    end)
    |> band(0xFF)
  end

  defp divisor do
    res0 = List.replace_at(List.duplicate(0, 16), 15, 1)

    {res, _root} =
      Enum.reduce(0..15, {res0, 1}, fn _, {res, root} ->
        res2 =
          Enum.reduce(0..15, res, fn j, r ->
            r1 = List.update_at(r, j, &gf_mul(&1, root))

            if j + 1 < 16 do
              List.update_at(r1, j, &bxor(&1, Enum.at(r1, j + 1)))
            else
              r1
            end
          end)

        {res2, gf_mul(root, 2)}
      end)

    res
  end

  defp remainder(data, divisor) do
    Enum.reduce(data, List.duplicate(0, 16), fn b, res ->
      factor = bxor(b, hd(res))
      shifted = tl(res) ++ [0]

      Enum.zip_with(shifted, divisor, fn s, d ->
        bxor(s, gf_mul(d, factor))
      end)
    end)
  end

  defp build_raw(mod) do
    rows =
      for mr <- 0..32 do
        if mr < 4 or mr >= 29 do
          :binary.copy(<<0xFF>>, @rb - 1) <> <<0xF0>>
        else
          mi = mr - 4

          bits =
            for x <- 0..(@dim - 1), into: <<>> do
              if x >= @border * @scale and x < @dim - @border * @scale do
                mx = div(x - @border * @scale, @scale)
                dark = :atomics.get(mod, mi * @n + mx + 1) == 1
                <<if(dark, do: 0, else: 1)::1>>
              else
                <<1::1>>
              end
            end

          <<bits::bitstring, 0::4>>
        end
      end

    for row <- rows, _ <- 1..@scale, into: <<>>, do: <<0, row::binary>>
  end

  defp deflate(data) do
    z = :zlib.open()

    try do
      :ok = :zlib.deflateInit(z, 1)
      out = :zlib.deflate(z, data, :finish)
      :ok = :zlib.deflateEnd(z)
      IO.iodata_to_binary(out)
    after
      :zlib.close(z)
    end
  end

  defp chunk(type, data) do
    crc = :erlang.crc32(<<type::binary, data::binary>>)
    <<byte_size(data)::32, type::binary, data::binary, crc::32>>
  end
end
