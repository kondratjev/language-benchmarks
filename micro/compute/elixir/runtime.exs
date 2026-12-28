defmodule Bench.Runtime do
  @spawn_n 100_000

  def spawn_bench, do: spawn_bench(@spawn_n)

  defp spawn_bench(n) do
    parent = self()

    Enum.each(0..(n - 1), fn i ->
      spawn(fn -> send(parent, {:v, rem(i * 31 + 7, 1000)}) end)
    end)

    sum_receive(n, 0)
  end

  defp sum_receive(0, acc), do: acc

  defp sum_receive(n, acc) do
    receive do
      {:v, v} -> sum_receive(n - 1, acc + v)
    end
  end
end
