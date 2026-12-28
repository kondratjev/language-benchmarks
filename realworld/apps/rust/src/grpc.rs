// gRPC server-streaming on :8001 (plaintext), alongside axum :8000.
pub mod pb {
    tonic::include_proto!("bench.events");
}

use futures_util::{stream, StreamExt};
use pb::{
    event_stream_server::{EventStream, EventStreamServer},
    Chunk, SubscribeRequest, TickEvent, UnaryRequest, UnaryResponse, UploadSummary,
};
use std::{pin::Pin, time::Duration};
use tonic::{Request, Response, Status, Streaming};

type SubscribeStream = Pin<Box<dyn futures_util::stream::Stream<Item = Result<TickEvent, Status>> + Send>>;

#[derive(Default)]
struct Svc;

#[tonic::async_trait]
impl EventStream for Svc {
    type SubscribeStream = SubscribeStream;

    async fn subscribe(
        &self,
        _req: Request<SubscribeRequest>,
    ) -> Result<Response<Self::SubscribeStream>, Status> {
        // Tick 0 immediately, then every 250ms; tonic drops this stream
        // future on client disconnect, cancelling the sleep.
        let s = stream::unfold(0i64, |tick| async move {
            if tick > 0 {
                tokio::time::sleep(Duration::from_millis(250)).await;
            }
            Some((Ok(TickEvent { tick }), tick + 1))
        });
        Ok(Response::new(Box::pin(s)))
    }

    async fn unary(
        &self,
        req: Request<UnaryRequest>,
    ) -> Result<Response<UnaryResponse>, Status> {
        let req = req.into_inner();
        Ok(Response::new(UnaryResponse {
            id: req.id,
            result: req.id.wrapping_mul(31).wrapping_add(req.n),
        }))
    }

    async fn upload(
        &self,
        req: Request<Streaming<Chunk>>,
    ) -> Result<Response<UploadSummary>, Status> {
        let mut stream = req.into_inner();
        let (mut count, mut sum) = (0i64, 0i64);
        while let Some(item) = stream.next().await {
            let chunk = item?;
            count += 1;
            sum += chunk.n;
        }
        Ok(Response::new(UploadSummary { count, sum }))
    }
}

pub fn spawn_grpc() {
    tokio::spawn(async move {
        let addr = "0.0.0.0:8001".parse().expect("grpc addr");
        let svc = EventStreamServer::new(Svc);
        if let Err(e) = tonic::transport::Server::builder()
            .add_service(svc)
            .serve(addr)
            .await
        {
            eprintln!("grpc server error: {e}");
        }
    });
}
