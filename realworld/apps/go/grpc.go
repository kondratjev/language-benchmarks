package main

import (
	"context"
	"errors"
	"io"
	"log"
	"net"
	"time"

	"google.golang.org/grpc"

	eventspb "rwgo/events"
)

type eventStreamServer struct {
	eventspb.UnimplementedEventStreamServer
}

func (s *eventStreamServer) Subscribe(req *eventspb.SubscribeRequest, stream grpc.ServerStreamingServer[eventspb.TickEvent]) error {
	for tick := int64(0); ; tick++ {
		if err := stream.Send(&eventspb.TickEvent{Tick: tick}); err != nil {
			return err //nolint:returnerrcheck // client gone
		}
		select {
		case <-stream.Context().Done():
			return nil
		case <-time.After(250 * time.Millisecond):
		}
	}
}

func (s *eventStreamServer) Unary(_ context.Context, req *eventspb.UnaryRequest) (*eventspb.UnaryResponse, error) {
	return &eventspb.UnaryResponse{Id: req.Id, Result: req.Id*31 + req.N}, nil
}

func (s *eventStreamServer) Upload(stream grpc.ClientStreamingServer[eventspb.Chunk, eventspb.UploadSummary]) error {
	var count, sum int64
	for {
		chunk, err := stream.Recv()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return err
		}
		count++
		sum += chunk.N
	}
	return stream.SendAndClose(&eventspb.UploadSummary{Count: count, Sum: sum})
}

func startGrpcServer() {
	lis, err := net.Listen("tcp", "0.0.0.0:8001")
	if err != nil {
		log.Fatal(err)
	}
	srv := grpc.NewServer()
	eventspb.RegisterEventStreamServer(srv, &eventStreamServer{})
	go func() { _ = srv.Serve(lis) }()
}
