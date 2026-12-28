defmodule Bench.Compression do
  @gzip_bytes 65_536
  @gzip_iters 200
  @brotli_iters 200
  @gzip_pattern "the quick brown fox jumps over the lazy dog 0123456789\n"

  def gzip_input do
    for i <- 0..(@gzip_bytes - 1), into: <<>> do
      <<:binary.at(@gzip_pattern, rem(i, byte_size(@gzip_pattern)))>>
    end
  end

  def gzip_bench(input) do
    Enum.reduce(1..@gzip_iters, {0, 0, <<>>}, fn _, {acc, _size, _out} ->
      c = gzip6(input)
      out = :zlib.gunzip(c)
      {acc + byte_size(out), byte_size(c), out}
    end)
  end

  def brotli_input do
    for i <- 0..(@gzip_bytes - 1), into: <<>> do
      <<:binary.at(@gzip_pattern, rem(i, byte_size(@gzip_pattern)))>>
    end
  end

  def brotli_bench(input) do
    Enum.reduce(1..@brotli_iters, {0, 0, <<>>}, fn _, {acc, _size, _out} ->
      {:ok, comp} = :brotli.encode(input, %{quality: 4, window: 22})
      {:ok, out} = :brotli.decode(comp)
      {acc + byte_size(out), byte_size(comp), out}
    end)
  end

  defp gzip6(data) do
    z = :zlib.open()

    try do
      :ok = :zlib.deflateInit(z, 6, :deflated, 31, 8, :default)
      out = :zlib.deflate(z, data, :finish)
      :ok = :zlib.deflateEnd(z)
      IO.iodata_to_binary(out)
    after
      :zlib.close(z)
    end
  end
end
