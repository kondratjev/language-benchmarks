defmodule Bench.Math do
  import Bitwise

  @fib_n 38
  @sieve_n 50_000_000
  @sort_n 2_000_000
  @alloc_n 500_000
  @dot_n 4_000_000
  @lru_cap 4096
  @lru_ops 500_000
  @lru_keys 100_000
  @mm_n 120
  @mm_iters 3

  def fib, do: fib(@fib_n)

  defp fib(n) when n < 2, do: n
  defp fib(n), do: fib(n - 1) + fib(n - 2)

  def sieve, do: sieve(@sieve_n)

  defp sieve(n) do
    half = div(n + 1, 2)
    arr = :atomics.new(half, signed: false)
    limit = :math.sqrt(n) |> trunc()
    sieve_mark(arr, 3, n, limit)
    max_idx = div(n - 1, 2)

    Enum.reduce(1..max_idx, 1, fn idx, acc ->
      if :atomics.get(arr, idx) == 0, do: acc + 1, else: acc
    end)
  end

  defp sieve_mark(_arr, i, _n, limit) when i > limit, do: :ok

  defp sieve_mark(arr, i, n, limit) do
    if :atomics.get(arr, div(i, 2)) == 0 do
      sieve_mark_multiples(arr, div(i * i, 2), i, div(n - 1, 2))
    end

    sieve_mark(arr, i + 2, n, limit)
  end

  defp sieve_mark_multiples(_arr, idx, _step, max) when idx > max, do: :ok

  defp sieve_mark_multiples(arr, idx, step, max) do
    :atomics.put(arr, idx, 1)
    sieve_mark_multiples(arr, idx + step, step, max)
  end

  def sort_bench, do: sort_bench(@sort_n)

  defp sort_bench(n) do
    {list, _} =
      Enum.reduce(1..n, {[], 2_463_534_242}, fn _, {acc, x} ->
        x1 = band(bxor(x, x <<< 13), 0xFFFFFFFF)
        x2 = band(bxor(x1, x1 >>> 17), 0xFFFFFFFF)
        x3 = band(bxor(x2, x2 <<< 5), 0xFFFFFFFF)
        {[x3 | acc], x3}
      end)

    list
    |> Enum.sort()
    |> Enum.reduce(0, fn v, acc -> acc + v end)
  end

  def alloc_bench, do: alloc_bench(@alloc_n)

  defp alloc_bench(n) do
    # 10 reps: rebuild fresh list + reduce each rep; return single-build total.
    Enum.reduce(1..10, 0, fn _, _ ->
      recs = for i <- 0..(n - 1), do: {i, rem(i * 17, 1000)}

      Enum.reduce(recs, 0, fn {i, v}, acc ->
        if rem(i, 2) == 0, do: acc + v, else: acc
      end)
    end)
  end

  def dot_bench, do: dot_bench(@dot_n)

  defp dot_bench(n) do
    a =
      for i <- 0..(n - 1), into: <<>> do
        <<(rem(i, 1024) * 0.5)::float-64-native>>
      end

    b =
      for i <- 0..(n - 1), into: <<>> do
        <<(rem(i * 31 + 7, 1024) * 0.25)::float-64-native>>
      end

    # 5 reps of dot_loop on same binaries (prep kept in place); checksum from single sum.
    sum = Enum.reduce(1..5, 0.0, fn _, _ -> dot_loop(a, b, 0.0) end)
    round(sum * 8)
  end

  defp dot_loop(<<>>, <<>>, sum), do: sum

  defp dot_loop(<<x::float-64-native, ra::binary>>, <<y::float-64-native, rb::binary>>, sum) do
    dot_loop(ra, rb, sum + x * y)
  end

  def lru_bench, do: lru_bench(@lru_ops, @lru_cap, @lru_keys)

  defp lru_bench(_ops, cap, keys) do
    lru_loop(0, 2_463_534_242, %{}, :queue.new(), 1, cap, keys, 0)
  end

  defp lru_loop(op, _x, _map, _q, _next_seq, _cap, _keys, acc) when op >= @lru_ops,
    do: acc

  defp lru_loop(op, x, map, q, next_seq, cap, keys, acc) do
    x1 = band(bxor(x, x <<< 13), 0xFFFFFFFF)
    x2 = band(bxor(x1, x1 >>> 17), 0xFFFFFFFF)
    x3 = band(bxor(x2, x2 <<< 5), 0xFFFFFFFF)
    key = rem(x3, keys)

    case Map.get(map, key) do
      nil ->
        val = rem(op * 31 + 7, 1000)
        map2 = Map.put(map, key, {val, next_seq})
        q2 = :queue.in({key, next_seq}, q)
        {map3, q3, acc2} =
          if map_size(map2) > cap do
            evict(map2, q2, acc, cap)
          else
            {map2, q2, acc}
          end
        lru_loop(op + 1, x3, map3, q3, next_seq + 1, cap, keys, acc2)

      {val, _} ->
        map2 = Map.put(map, key, {val, next_seq})
        q2 = :queue.in({key, next_seq}, q)
        lru_loop(op + 1, x3, map2, q2, next_seq + 1, cap, keys, acc + val)
    end
  end

  defp evict(map, q, acc, cap) do
    {{:value, {key, seq}}, q2} = :queue.out(q)

    case Map.get(map, key) do
      {val, ^seq} ->
        {Map.delete(map, key), q2, acc + val}
      _ ->
        evict(map, q2, acc, cap)
    end
  end

  def bigint_bench do
    acc = Enum.reduce(2..2000, 1, fn i, a -> a * i end)
    rem(acc, 1_000_000_007)
  end

  def matmul_bench, do: matmul_bench(@mm_n, @mm_iters)

  defp matmul_bench(n, iters) do
    a =
      List.to_tuple(
        for i <- 0..(n - 1) do
          List.to_tuple(for j <- 0..(n - 1), do: rem(i * 31 + j * 17, 1000) / 1000.0)
        end
      )

    bt =
      List.to_tuple(
        for j <- 0..(n - 1) do
          List.to_tuple(for i <- 0..(n - 1), do: rem(i * 13 + j * 29, 1000) / 1000.0)
        end
      )

    total =
      Enum.reduce(1..iters, 0.0, fn _, _ ->
        Enum.reduce(0..(n - 1), 0.0, fn i, tot ->
          ai = elem(a, i)

          Enum.reduce(0..(n - 1), tot, fn j, acc ->
            acc + dot_tuple(ai, elem(bt, j), 0, n, 0.0)
          end)
        end)
      end)

    round(total * 1000)
  end

  defp dot_tuple(_ai, _bj, k, n, acc) when k == n, do: acc

  defp dot_tuple(ai, bj, k, n, acc) do
    dot_tuple(ai, bj, k + 1, n, acc + elem(ai, k) * elem(bj, k))
  end
end
