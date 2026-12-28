defmodule Bench.Events.SubscribeRequest do
  @moduledoc false

  use Protobuf,
    full_name: "bench.events.SubscribeRequest",
    protoc_gen_elixir_version: "0.17.1",
    syntax: :proto3
end

defmodule Bench.Events.TickEvent do
  @moduledoc false

  use Protobuf,
    full_name: "bench.events.TickEvent",
    protoc_gen_elixir_version: "0.17.1",
    syntax: :proto3

  field :tick, 1, type: :int64
end

defmodule Bench.Events.UnaryRequest do
  @moduledoc false

  use Protobuf,
    full_name: "bench.events.UnaryRequest",
    protoc_gen_elixir_version: "0.17.1",
    syntax: :proto3

  field :id, 1, type: :int64
  field :n, 2, type: :int64
end

defmodule Bench.Events.UnaryResponse do
  @moduledoc false

  use Protobuf,
    full_name: "bench.events.UnaryResponse",
    protoc_gen_elixir_version: "0.17.1",
    syntax: :proto3

  field :id, 1, type: :int64
  field :result, 2, type: :int64
end

defmodule Bench.Events.Chunk do
  @moduledoc false

  use Protobuf,
    full_name: "bench.events.Chunk",
    protoc_gen_elixir_version: "0.17.1",
    syntax: :proto3

  field :n, 1, type: :int64
end

defmodule Bench.Events.UploadSummary do
  @moduledoc false

  use Protobuf,
    full_name: "bench.events.UploadSummary",
    protoc_gen_elixir_version: "0.17.1",
    syntax: :proto3

  field :count, 1, type: :int64
  field :sum, 2, type: :int64
end

defmodule Bench.Events.EventStream.Service do
  @moduledoc false

  use GRPC.Service, name: "bench.events.EventStream", protoc_gen_elixir_version: "0.17.1"

  rpc :Subscribe, Bench.Events.SubscribeRequest, stream(Bench.Events.TickEvent)

  rpc :Unary, Bench.Events.UnaryRequest, Bench.Events.UnaryResponse

  rpc :Upload, stream(Bench.Events.Chunk), Bench.Events.UploadSummary
end

defmodule Bench.Events.EventStream.Stub do
  @moduledoc false

  use GRPC.Stub, service: Bench.Events.EventStream.Service
end
