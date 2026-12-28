require "zlib"
require "stringio"
require "brotli"

GZIP_BYTES = 65_536
GZIP_ITERS = 200
BROTLI_ITERS = 200
GZIP_PATTERN = "the quick brown fox jumps over the lazy dog 0123456789\n"

def brotli_bench(input)
  opts = { quality: 4, lgwin: 22, mode: :generic }
  acc = 0
  size = 0
  out = ""
  BROTLI_ITERS.times do
    compressed = Brotli.deflate(input, opts)
    out = Brotli.inflate(compressed)
    acc += out.bytesize
    size = compressed.bytesize
  end
  [acc, size, out]
end

def gzip_bench(input)
  acc = 0
  size = 0
  out = ""
  GZIP_ITERS.times do
    io = StringIO.new("".b)
    gz = Zlib::GzipWriter.new(io, 6)
    gz.write(input)
    gz.close
    compressed = io.string
    reader = Zlib::GzipReader.new(StringIO.new(compressed))
    out = reader.read
    reader.close
    acc += out.bytesize
    size = compressed.bytesize
  end
  [acc, size, out]
end
