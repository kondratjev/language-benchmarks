$LOAD_PATH.unshift File.expand_path("gen", __dir__)

require "grpc"
require_relative "gen/events_pb"
require_relative "gen/events_services_pb"

# Mirrors Go grpc.go: Subscribe ticks every 250ms, Unary id*31+n,
# Upload counts chunks and sums n. Runs as its own process (see Dockerfile
# CMD), like the PHP side processes on other stacks.
class EventStreamServer < Bench::Events::EventStream::Service
  def subscribe(req, call)
    return enum_for(:subscribe, req, call) unless block_given?

    i = 0
    loop do
      break if call.cancelled?

      yield Bench::Events::TickEvent.new(tick: i)
      sleep 0.25
      i += 1
    end
  rescue GRPC::Core::CallError, GRPC::Cancelled
    # client went away (remote_send raises on a cancelled call)
    nil
  end

  def unary(req, _call)
    Bench::Events::UnaryResponse.new(id: req.id, result: req.id * 31 + req.n)
  end

  def upload(call)
    count = 0
    sum = 0
    call.each_remote_read do |chunk|
      count += 1
      sum += chunk.n
    end
    Bench::Events::UploadSummary.new(count: count, sum: sum)
  end
end

server = GRPC::RpcServer.new(pool_size: 1024)
server.add_http2_port("0.0.0.0:8001", :this_port_is_insecure)
server.handle(EventStreamServer.new)
trap("TERM") { server.stop }
trap("INT") { server.stop }
server.run
