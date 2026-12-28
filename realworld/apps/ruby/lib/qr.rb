require "zlib"

# QR Code v2-M (25x25, mask 0) as a 1-bit grayscale PNG. Faithful port of
# Go qr.go; PNG bytes are cached after the first build.
module QrHandlers
  QR_PAYLOAD = "https://example.com/bench"
  QR_PX = 396 # 33 modules * 12 px
  QR_ROW_BYTES = (QR_PX + 7) / 8
  QR_STRIDE = 1 + QR_ROW_BYTES
  QR_SCALE = 12

  class << self
    def png
      @png ||= build_png
    end

    private

    def gf_mul(x, y)
      z = 0
      7.downto(0) do |i|
        z = (z << 1) ^ ((z >> 7) * 0x11D)
        z ^= x if (y & (1 << i)) != 0
      end
      z & 0xFF
    end

    def divisor
      res = Array.new(16, 0)
      res[15] = 1
      root = 1
      16.times do
        16.times do |j|
          res[j] = gf_mul(res[j], root)
          res[j] ^= res[j + 1] if j + 1 < 16
        end
        root = gf_mul(root, 2)
      end
      res
    end

    def remainder(data, div)
      res = Array.new(16, 0)
      data.each do |b|
        factor = b ^ res[0]
        15.times { |i| res[i] = res[i + 1] }
        res[15] = 0
        16.times { |i| res[i] ^= gf_mul(div[i], factor) }
      end
      res
    end

    def codewords(payload)
      bits = Array.new(224, 0)
      blen = 0
      append_bits = lambda do |v, n|
        (n - 1).downto(0) do |k|
          bits[blen] = (v >> k) & 1
          blen += 1
        end
      end
      append_bits.call(0x4, 4)
      append_bits.call(payload.bytesize, 8)
      payload.each_byte { |b| append_bits.call(b, 8) }
      # Go: for t:=0; t<4 && blen<224; t++ { bits[blen]=0; blen++ }
      t = 0
      while t < 4 && blen < 224
        bits[blen] = 0
        blen += 1
        t += 1
      end
      while (blen % 8) != 0
        bits[blen] = 0
        blen += 1
      end
      dc = Array.new(28, 0)
      full = blen / 8
      full.times do |i|
        v = 0
        8.times { |j| v = (v << 1) | bits[i * 8 + j] }
        dc[i] = v
      end
      pads = [0xEC, 0x11]
      k = 0
      (full...28).each do |pos|
        dc[pos] = pads[k % 2]
        k += 1
      end
      dc + remainder(dc, divisor)
    end

    def build_matrix(payload)
      n = 25
      modules = Array.new(n) { Array.new(n, false) }
      is_func = Array.new(n) { Array.new(n, false) }
      set_func = lambda do |x, y, dark|
        next if x.negative? || y.negative? || x >= n || y >= n

        modules[y][x] = dark
        is_func[y][x] = true
      end
      finder = lambda do |cx, cy|
        (-4..4).each do |dy|
          (-4..4).each do |dx|
            dist = [dx.abs, dy.abs].max
            set_func.call(cx + dx, cy + dy, dist != 2 && dist != 4)
          end
        end
      end
      alignment = lambda do |cx, cy|
        (-2..2).each do |dy|
          (-2..2).each do |dx|
            dist = [dx.abs, dy.abs].max
            set_func.call(cx + dx, cy + dy, dist != 1)
          end
        end
      end
      format = lambda do |mask|
        rem = mask
        10.times { rem = (rem << 1) ^ ((rem >> 9) * 0x537) }
        bits_val = ((mask << 10) | rem) ^ 0x5412
        bit = ->(i) { ((bits_val >> i) & 1) != 0 }
        6.times { |i| set_func.call(8, i, bit.call(i)) }
        set_func.call(8, 7, bit.call(6))
        set_func.call(8, 8, bit.call(7))
        set_func.call(7, 8, bit.call(8))
        (9...15).each { |i| set_func.call(14 - i, 8, bit.call(i)) }
        8.times { |i| set_func.call(24 - i, 8, bit.call(i)) }
        (8...15).each { |i| set_func.call(8, 25 - 15 + i, bit.call(i)) }
        set_func.call(8, 25 - 8, true)
      end

      n.times do |i|
        even = (i % 2).zero?
        set_func.call(6, i, even)
        set_func.call(i, 6, even)
      end
      finder.call(3, 3)
      finder.call(21, 3)
      finder.call(3, 21)
      alignment.call(18, 18)
      format.call(0)

      cws = codewords(payload)
      bit_stream = Array.new(352, 0)
      bpos = 0
      cws.each do |b|
        7.downto(0) do |k|
          bit_stream[bpos] = (b >> k) & 1
          bpos += 1
        end
      end
      idx = 0
      right = 24
      while right >= 1
        right = 5 if right == 6
        n.times do |vert|
          2.times do |j|
            x = right - j
            upward = ((right + 1) & 2).zero?
            y = upward ? (n - 1 - vert) : vert
            if !is_func[y][x] && idx < 352
              modules[y][x] = (bit_stream[idx] == 1)
              idx += 1
            end
          end
        end
        right -= 2
      end
      n.times do |y|
        n.times do |x|
          modules[y][x] = !modules[y][x] if !is_func[y][x] && ((x + y) % 2).zero?
        end
      end
      format.call(0)
      modules
    end

    def chunk(type, data)
      [data.bytesize].pack("N") + type.b + data.b + [Zlib.crc32(type.b + data.b)].pack("N")
    end

    def build_png
      bmp = build_matrix(QR_PAYLOAD)
      tail = QR_ROW_BYTES * 8 - QR_PX
      white = Array.new(QR_ROW_BYTES, 0xFF)
      white[QR_ROW_BYTES - 1] = (0xFF << tail) & 0xFF
      raw = String.new(encoding: Encoding::BINARY).ljust(QR_STRIDE * QR_PX, "\x00".b)
      33.times do |mr|
        row = white.dup
        mi = mr - 4
        if mi >= 0 && mi < 25
          25.times do |mx|
            next unless bmp[mi][mx]

            base = (mx + 4) * QR_SCALE
            (base...(base + QR_SCALE)).each do |x|
              row[x >> 3] &= ~(0x80 >> (x & 7))
            end
          end
        end
        QR_SCALE.times do |dy|
          off = (mr * QR_SCALE + dy) * QR_STRIDE
          raw.setbyte(off, 0)
          QR_ROW_BYTES.times { |i| raw.setbyte(off + 1 + i, row[i] & 0xFF) }
        end
      end
      ihdr_data = [0, 0, 1, 0x8C, 0, 0, 1, 0x8C, 1, 0, 0, 0, 0].pack("C*")
      idat = Zlib::Deflate.deflate(raw, 1)
      "\x89PNG\r\n\x1A\n".b + chunk("IHDR", ihdr_data) + chunk("IDAT", idat) +
        [0, 0, 0, 0, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82].pack("C*")
    end
  end

  # GET /qr
  def handle_qr
    status 200
    content_type "image/png"
    QrHandlers.png
  end
end
