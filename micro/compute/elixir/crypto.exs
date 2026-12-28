defmodule Bench.Crypto do
  import Bitwise

  @hash_bytes 64 * 1024 * 1024
  @hash_passes 4
  @ed_iters 10_000
  @hmac_iters 20_000
  @hmac_msg_bytes 4096
  @aes_iters 20_000
  @aes_msg_bytes 4096

  def hash_buf do
    pattern =
      for i <- 0..255, into: <<>> do
        <<band(i * 31 + 7, 255)>>
      end

    :binary.copy(pattern, div(@hash_bytes, 256))
  end

  def hash_bench(buf), do: fnv1a(buf, @hash_passes)

  def sha256_bench(buf) do
    :crypto.hash(:sha256, buf) |> Base.encode16(case: :lower)
  end

  def fnv1a(bin, passes) do
    Enum.reduce(1..passes, 0x811C9DC5, fn _, h0 ->
      for <<b <- bin>>, reduce: h0 do
        h -> band(bxor(h, b) * 16_777_619, 0xFFFFFFFF)
      end
    end)
  end

  def hmac_input do
    key = for i <- 0..31, into: <<>>, do: <<band(i * 7 + 3, 255)>>
    msg = for i <- 0..(@hmac_msg_bytes - 1), into: <<>>, do: <<band(i * 31 + 7, 255)>>
    {key, msg}
  end

  def hmac_bench(key, msg) do
    Enum.reduce(1..@hmac_iters, <<>>, fn _, _ ->
      :crypto.mac(:hmac, :sha256, key, msg)
    end)
  end

  def ed25519_bench, do: ed25519_bench(@ed_iters)

  defp ed25519_bench(iters) do
    seed = :binary.list_to_bin(Enum.to_list(0..31))
    {pub, priv} = :crypto.generate_key(:eddsa, :ed25519, seed)
    msg = :binary.list_to_bin(for i <- 0..63, do: band(i * 7 + 3, 255))

    sig =
      Enum.reduce(1..iters, nil, fn _, _ ->
        s = :crypto.sign(:eddsa, :none, msg, [priv, :ed25519])
        true = :crypto.verify(:eddsa, :none, msg, s, [pub, :ed25519])
        s
      end)

    :binary.decode_unsigned(binary_part(sig, 0, 4))
  end

  def aes_bench, do: aes_bench(@aes_iters)

  defp aes_bench(iters) do
    key = for i <- 0..31, into: <<>>, do: <<band(i * 7 + 3, 255)>>
    iv = for i <- 0..7, into: <<>>, do: <<band(i * 3 + 11, 255)>>
    msg = for i <- 0..(@aes_msg_bytes - 1), into: <<>>, do: <<band(i * 31 + 7, 255)>>
    aad = "bench-aad-000001"

    tag =
      Enum.reduce(0..(iters - 1), <<>>, fn it, _ ->
        nonce = iv <> <<it::32>>
        {ct, tag} = :crypto.crypto_one_time_aead(:aes_256_gcm, key, nonce, msg, aad, 16, true)
        ^msg = :crypto.crypto_one_time_aead(:aes_256_gcm, key, nonce, ct, aad, tag, false)
        tag
      end)

    Base.encode16(tag, case: :lower)
  end
end
