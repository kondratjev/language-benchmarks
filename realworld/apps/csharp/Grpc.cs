using Grpc.Core;

namespace Rw;

internal sealed class EventStreamService : Bench.Events.EventStream.EventStreamBase
{
    public override Task<Bench.Events.UnaryResponse> Unary(
        Bench.Events.UnaryRequest request,
        ServerCallContext context)
    {
        return Task.FromResult(new Bench.Events.UnaryResponse
        {
            Id = request.Id,
            Result = request.Id * 31 + request.N,
        });
    }

    public override async Task<Bench.Events.UploadSummary> Upload(
        IAsyncStreamReader<Bench.Events.Chunk> requestStream,
        ServerCallContext context)
    {
        long count = 0, sum = 0;
        while (await requestStream.MoveNext(context.CancellationToken))
        {
            count++;
            sum += requestStream.Current.N;
        }
        return new Bench.Events.UploadSummary { Count = count, Sum = sum };
    }

    public override async Task Subscribe(
        Bench.Events.SubscribeRequest request,
        IServerStreamWriter<Bench.Events.TickEvent> responseStream,
        ServerCallContext context)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMilliseconds(250));
        for (long tick = 0; !context.CancellationToken.IsCancellationRequested; tick++)
        {
            await responseStream.WriteAsync(new Bench.Events.TickEvent { Tick = tick });
            try
            {
                if (!await timer.WaitForNextTickAsync(context.CancellationToken))
                    break;
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }
}
