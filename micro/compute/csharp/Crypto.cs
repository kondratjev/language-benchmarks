using System.Buffers.Binary;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using Org.BouncyCastle.Crypto.Parameters;
using Org.BouncyCastle.Crypto.Signers;

namespace Bench;

internal static partial class Program
{
    private const int HashPasses = 4;
    private const int EdIters = 10_000;
    private const int HmacIters = 20_000;
    private const int HmacMsgBytes = 4096;
    private const int AesIters = 20_000;
    private const int AesMsgBytes = 4096;

    private static uint Fnv1a(byte[] buf, int passes)
    {
        uint h = 2166136261;
        unchecked
        {
            for (int p = 0; p < passes; p++)
            {
                for (int i = 0; i < buf.Length; i++)
                {
                    h ^= buf[i];
                    h *= 16777619;
                }
            }
        }
        return h;
    }

    private static void Ed25519Bench()
    {
        var seed = new byte[32];
        for (int i = 0; i < seed.Length; i++) seed[i] = (byte)i;
        var msg = new byte[64];
        for (int i = 0; i < msg.Length; i++) msg[i] = (byte)((i * 7 + 3) & 0xff);
        var priv = new Ed25519PrivateKeyParameters(seed, 0);
        var pub = priv.GeneratePublicKey();
        var signer = new Ed25519Signer();
        var verifier = new Ed25519Signer();
        byte[] sig = Array.Empty<byte>();
        var sw = Stopwatch.StartNew();
        for (int i = 0; i < EdIters; i++)
        {
            signer.Init(true, priv);
            signer.BlockUpdate(msg, 0, msg.Length);
            sig = signer.GenerateSignature();
            verifier.Init(false, pub);
            verifier.BlockUpdate(msg, 0, msg.Length);
            if (!verifier.VerifySignature(sig)) throw new Exception("ed25519 verify failed");
        }
        double ms = sw.Elapsed.TotalMilliseconds;
        uint checksum = BinaryPrimitives.ReadUInt32BigEndian(sig.AsSpan(0, 4));
        Report("ed25519", ms, checksum.ToString());
    }

    private static void HmacBench()
    {
        var key = new byte[32];
        for (int i = 0; i < key.Length; i++) key[i] = (byte)((i * 7 + 3) & 0xff);
        var msg = new byte[HmacMsgBytes];
        for (int i = 0; i < msg.Length; i++) msg[i] = (byte)((i * 31 + 7) & 0xff);
        byte[] digest = Array.Empty<byte>();
        var sw = Stopwatch.StartNew();
        for (int it = 0; it < HmacIters; it++)
        {
            digest = HMACSHA256.HashData(key, msg);
        }
        Report("hmac", sw.Elapsed.TotalMilliseconds, Convert.ToHexString(digest).ToLowerInvariant());
    }

    private static void AesGcmBench()
    {
        var key = new byte[32];
        for (int i = 0; i < key.Length; i++) key[i] = (byte)((i * 7 + 3) & 0xff);
        var nonce = new byte[12];
        for (int i = 0; i < nonce.Length; i++) nonce[i] = (byte)((i * 3 + 11) & 0xff);
        var msg = new byte[AesMsgBytes];
        for (int i = 0; i < msg.Length; i++) msg[i] = (byte)((i * 31 + 7) & 0xff);
        var aad = Encoding.ASCII.GetBytes("bench-aad-000001");
        var cipher = new byte[AesMsgBytes];
        var plain = new byte[AesMsgBytes];
        var tag = new byte[16];
        using var aes = new AesGcm(key, 16);
        var sw = Stopwatch.StartNew();
        for (int it = 0; it < AesIters; it++)
        {
            nonce[8] = (byte)(it >> 24);
            nonce[9] = (byte)(it >> 16);
            nonce[10] = (byte)(it >> 8);
            nonce[11] = (byte)it;
            aes.Encrypt(nonce, msg, cipher, tag, aad);
            aes.Decrypt(nonce, cipher, tag, plain, aad);
            if (plain[0] != msg[0] || plain[AesMsgBytes - 1] != msg[AesMsgBytes - 1])
                throw new Exception("aes failed");
        }
        Report("aesgcm", sw.Elapsed.TotalMilliseconds, Convert.ToHexString(tag).ToLowerInvariant());
    }
}
