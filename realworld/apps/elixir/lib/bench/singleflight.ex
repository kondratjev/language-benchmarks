defmodule Bench.Singleflight do
  use GenServer

  def start_link(_), do: GenServer.start_link(__MODULE__, %{}, name: __MODULE__)

  def fetch(key, fun) do
    case GenServer.call(__MODULE__, {:start, key}, 15_000) do
      :run ->
        result =
          try do
            fun.()
          catch
            _, _ -> :error
          end

        GenServer.call(__MODULE__, {:done, key, result})
        result

      result ->
        result
    end
  end

  @impl true
  def init(_), do: {:ok, %{}}

  @impl true
  def handle_call({:start, key}, from, state) do
    case Map.get(state, key) do
      nil -> {:reply, :run, Map.put(state, key, [])}
      waiters -> {:noreply, Map.put(state, key, [from | waiters])}
    end
  end

  def handle_call({:done, key, result}, _from, state) do
    {waiters, state} = Map.pop(state, key, [])
    Enum.each(waiters, fn from -> GenServer.reply(from, result) end)
    {:reply, :ok, state}
  end
end
