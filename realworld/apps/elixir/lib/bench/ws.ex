defmodule Bench.Ws do
  @behaviour WebSock

  def upgrade(conn) do
    Plug.Conn.upgrade_adapter(conn, :websocket, {__MODULE__, nil, []})
  end

  @impl WebSock
  def init(_state) do
    Process.send_after(self(), :tick, 250)
    {:push, {:text, ~s({"tick":0})}, 0}
  end

  @impl WebSock
  def handle_info(:tick, tick) do
    Process.send_after(self(), :tick, 250)
    next = tick + 1
    {:push, {:text, ~s({"tick":#{next}})}, next}
  end

  def handle_info(_msg, state), do: {:ok, state}

  @impl WebSock
  def handle_in(_msg, state), do: {:ok, state}

  @impl WebSock
  def terminate(_reason, _state), do: :ok
end

defmodule Bench.WsBroadcast do
  @behaviour WebSock
  @table :ws_bcast

  def upgrade(conn) do
    ensure_table()
    Plug.Conn.upgrade_adapter(conn, :websocket, {__MODULE__, nil, []})
  end

  # ETS table is owned by Bench.main (created there); this lazy fallback covers direct module use.
  defp ensure_table do
    if :ets.whereis(@table) == :undefined do
      try do
        :ets.new(@table, [:named_table, :public, :set, {:write_concurrency, true}])
      rescue
        ArgumentError -> :ok
      end
    end

    :ok
  end

  @impl WebSock
  def init(_state) do
    ensure_table()
    :ets.insert(@table, {self()})
    {:ok, nil}
  end

  @impl WebSock
  def handle_in(frame, state) do
    # WebSock delivers {payload, opcode: :text}; keep {:text, payload} fallback.
    payload =
      case frame do
        {data, opcode: :text} -> data
        {:text, data} -> data
        _ -> nil
      end

    if payload do
      for {pid} <- :ets.tab2list(@table) do
        if Process.alive?(pid), do: send(pid, {:broadcast, payload})
      end
    end

    {:ok, state}
  end

  @impl WebSock
  def handle_info({:broadcast, msg}, state), do: {:push, {:text, msg}, state}
  def handle_info(_msg, state), do: {:ok, state}

  @impl WebSock
  def terminate(_reason, _state) do
    if :ets.whereis(@table) != :undefined, do: :ets.delete(@table, self())
    :ok
  end
end
