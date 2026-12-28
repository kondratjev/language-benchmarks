defmodule Bench.EventStreamServer do
  use GRPC.Server, service: Bench.Events.EventStream.Service

  alias Bench.Events.{TickEvent, UnaryResponse, UploadSummary}

  def subscribe(_request, stream) do
    loop(stream, 0)
  end

  def unary(request, _stream) do
    %UnaryResponse{id: request.id, result: request.id * 31 + request.n}
  end

  def upload(stream, _server_stream) do
    {count, sum} =
      Enum.reduce(stream, {0, 0}, fn chunk, {c, s} -> {c + 1, s + chunk.n} end)

    %UploadSummary{count: count, sum: sum}
  end

  defp loop(stream, tick) do
    GRPC.Server.send_reply(stream, %TickEvent{tick: tick})
    Process.sleep(250)
    loop(stream, tick + 1)
  end
end

defmodule Bench.GrpcEndpoint do
  use GRPC.Endpoint

  run Bench.EventStreamServer
end
