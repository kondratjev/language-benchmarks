require "openssl"

HASH_BYTES = 64 * 1024 * 1024
HASH_PASSES = 4
ED_ITERS = 10_000
HMAC_ITERS = 20_000
HMAC_MSG_BYTES = 4096
AES_ITERS = 20_000
AES_MSG_BYTES = 4096

def fnv1a(buf, passes)
  h = 2166136261
  passes.times do
    buf.each_byte do |b|
      h ^= b
      h = (h * 16777619) & 0xFFFFFFFF
    end
  end
  h
end

def sha256_bench(input)
  OpenSSL::Digest::SHA256.hexdigest(input)
end

def ed25519_bench
  seed = (0...32).to_a.pack("C*")
  key = OpenSSL::PKey.new_raw_private_key("ED25519", seed)
  pub = OpenSSL::PKey.new_raw_public_key("ED25519", key.raw_public_key)
  msg = (0...64).map { |i| (i * 7 + 3) & 0xff }.pack("C*")
  start = Process.clock_gettime(Process::CLOCK_MONOTONIC) * 1000.0
  sig = nil
  ED_ITERS.times do
    sig = key.sign(nil, msg)
    raise "verify failed" unless pub.verify(nil, sig, msg)
  end
  ms = Process.clock_gettime(Process::CLOCK_MONOTONIC) * 1000.0 - start
  [sig.byteslice(0, 4).unpack1("N"), ms]
end

def hmac_bench
  key = (0...32).map { |i| (i * 7 + 3) & 0xff }.pack("C*")
  msg = (0...HMAC_MSG_BYTES).map { |i| (i * 31 + 7) & 0xff }.pack("C*")
  digest = ""
  start = Process.clock_gettime(Process::CLOCK_MONOTONIC) * 1000.0
  HMAC_ITERS.times do
    digest = OpenSSL::HMAC.hexdigest("SHA256", key, msg)
  end
  ms = Process.clock_gettime(Process::CLOCK_MONOTONIC) * 1000.0 - start
  [digest, ms]
end

def aes_gcm_bench
  key = (0...32).map { |i| (i * 7 + 3) & 0xff }.pack("C*")
  nonce_base = (0...12).map { |i| (i * 3 + 11) & 0xff }.pack("C*")
  msg = (0...AES_MSG_BYTES).map { |i| (i * 31 + 7) & 0xff }.pack("C*")
  aad = "bench-aad-000001"
  tag = nil
  start = Process.clock_gettime(Process::CLOCK_MONOTONIC) * 1000.0
  AES_ITERS.times do |it|
    nonce = nonce_base.dup
    nonce[8, 4] = [it].pack("N")

    enc = OpenSSL::Cipher.new("aes-256-gcm")
    enc.encrypt
    enc.key = key
    enc.iv = nonce
    enc.auth_data = aad
    ct = enc.update(msg) + enc.final
    tag = enc.auth_tag

    dec = OpenSSL::Cipher.new("aes-256-gcm")
    dec.decrypt
    dec.key = key
    dec.iv = nonce
    dec.auth_data = aad
    dec.auth_tag = tag
    pt = dec.update(ct) + dec.final
    if pt.bytesize != msg.bytesize || pt.getbyte(0) != msg.getbyte(0) || pt.getbyte(-1) != msg.getbyte(-1)
      raise "aes failed"
    end
  end
  ms = Process.clock_gettime(Process::CLOCK_MONOTONIC) * 1000.0 - start
  [tag.unpack1("H*"), ms]
end
