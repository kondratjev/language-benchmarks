package bench.events;

import static io.grpc.MethodDescriptor.generateFullMethodName;

/**
 * <pre>
 * Server-streaming tick events: Subscribe sends tick 0 immediately,
 * then one TickEvent every 250 ms until the client cancels.
 * </pre>
 */
@javax.annotation.Generated(
    value = "by gRPC proto compiler (version 1.68.1)",
    comments = "Source: events.proto")
@io.grpc.stub.annotations.GrpcGenerated
public final class EventStreamGrpc {

  private EventStreamGrpc() {}

  public static final java.lang.String SERVICE_NAME = "bench.events.EventStream";

  // Static method descriptors that strictly reflect the proto.
  private static volatile io.grpc.MethodDescriptor<bench.events.Events.SubscribeRequest,
      bench.events.Events.TickEvent> getSubscribeMethod;

  @io.grpc.stub.annotations.RpcMethod(
      fullMethodName = SERVICE_NAME + '/' + "Subscribe",
      requestType = bench.events.Events.SubscribeRequest.class,
      responseType = bench.events.Events.TickEvent.class,
      methodType = io.grpc.MethodDescriptor.MethodType.SERVER_STREAMING)
  public static io.grpc.MethodDescriptor<bench.events.Events.SubscribeRequest,
      bench.events.Events.TickEvent> getSubscribeMethod() {
    io.grpc.MethodDescriptor<bench.events.Events.SubscribeRequest, bench.events.Events.TickEvent> getSubscribeMethod;
    if ((getSubscribeMethod = EventStreamGrpc.getSubscribeMethod) == null) {
      synchronized (EventStreamGrpc.class) {
        if ((getSubscribeMethod = EventStreamGrpc.getSubscribeMethod) == null) {
          EventStreamGrpc.getSubscribeMethod = getSubscribeMethod =
              io.grpc.MethodDescriptor.<bench.events.Events.SubscribeRequest, bench.events.Events.TickEvent>newBuilder()
              .setType(io.grpc.MethodDescriptor.MethodType.SERVER_STREAMING)
              .setFullMethodName(generateFullMethodName(SERVICE_NAME, "Subscribe"))
              .setSampledToLocalTracing(true)
              .setRequestMarshaller(io.grpc.protobuf.ProtoUtils.marshaller(
                  bench.events.Events.SubscribeRequest.getDefaultInstance()))
              .setResponseMarshaller(io.grpc.protobuf.ProtoUtils.marshaller(
                  bench.events.Events.TickEvent.getDefaultInstance()))
              .setSchemaDescriptor(new EventStreamMethodDescriptorSupplier("Subscribe"))
              .build();
        }
      }
    }
    return getSubscribeMethod;
  }

  private static volatile io.grpc.MethodDescriptor<bench.events.Events.UnaryRequest,
      bench.events.Events.UnaryResponse> getUnaryMethod;

  @io.grpc.stub.annotations.RpcMethod(
      fullMethodName = SERVICE_NAME + '/' + "Unary",
      requestType = bench.events.Events.UnaryRequest.class,
      responseType = bench.events.Events.UnaryResponse.class,
      methodType = io.grpc.MethodDescriptor.MethodType.UNARY)
  public static io.grpc.MethodDescriptor<bench.events.Events.UnaryRequest,
      bench.events.Events.UnaryResponse> getUnaryMethod() {
    io.grpc.MethodDescriptor<bench.events.Events.UnaryRequest, bench.events.Events.UnaryResponse> getUnaryMethod;
    if ((getUnaryMethod = EventStreamGrpc.getUnaryMethod) == null) {
      synchronized (EventStreamGrpc.class) {
        if ((getUnaryMethod = EventStreamGrpc.getUnaryMethod) == null) {
          EventStreamGrpc.getUnaryMethod = getUnaryMethod =
              io.grpc.MethodDescriptor.<bench.events.Events.UnaryRequest, bench.events.Events.UnaryResponse>newBuilder()
              .setType(io.grpc.MethodDescriptor.MethodType.UNARY)
              .setFullMethodName(generateFullMethodName(SERVICE_NAME, "Unary"))
              .setSampledToLocalTracing(true)
              .setRequestMarshaller(io.grpc.protobuf.ProtoUtils.marshaller(
                  bench.events.Events.UnaryRequest.getDefaultInstance()))
              .setResponseMarshaller(io.grpc.protobuf.ProtoUtils.marshaller(
                  bench.events.Events.UnaryResponse.getDefaultInstance()))
              .setSchemaDescriptor(new EventStreamMethodDescriptorSupplier("Unary"))
              .build();
        }
      }
    }
    return getUnaryMethod;
  }

  private static volatile io.grpc.MethodDescriptor<bench.events.Events.Chunk,
      bench.events.Events.UploadSummary> getUploadMethod;

  @io.grpc.stub.annotations.RpcMethod(
      fullMethodName = SERVICE_NAME + '/' + "Upload",
      requestType = bench.events.Events.Chunk.class,
      responseType = bench.events.Events.UploadSummary.class,
      methodType = io.grpc.MethodDescriptor.MethodType.CLIENT_STREAMING)
  public static io.grpc.MethodDescriptor<bench.events.Events.Chunk,
      bench.events.Events.UploadSummary> getUploadMethod() {
    io.grpc.MethodDescriptor<bench.events.Events.Chunk, bench.events.Events.UploadSummary> getUploadMethod;
    if ((getUploadMethod = EventStreamGrpc.getUploadMethod) == null) {
      synchronized (EventStreamGrpc.class) {
        if ((getUploadMethod = EventStreamGrpc.getUploadMethod) == null) {
          EventStreamGrpc.getUploadMethod = getUploadMethod =
              io.grpc.MethodDescriptor.<bench.events.Events.Chunk, bench.events.Events.UploadSummary>newBuilder()
              .setType(io.grpc.MethodDescriptor.MethodType.CLIENT_STREAMING)
              .setFullMethodName(generateFullMethodName(SERVICE_NAME, "Upload"))
              .setSampledToLocalTracing(true)
              .setRequestMarshaller(io.grpc.protobuf.ProtoUtils.marshaller(
                  bench.events.Events.Chunk.getDefaultInstance()))
              .setResponseMarshaller(io.grpc.protobuf.ProtoUtils.marshaller(
                  bench.events.Events.UploadSummary.getDefaultInstance()))
              .setSchemaDescriptor(new EventStreamMethodDescriptorSupplier("Upload"))
              .build();
        }
      }
    }
    return getUploadMethod;
  }

  /**
   * Creates a new async stub that supports all call types for the service
   */
  public static EventStreamStub newStub(io.grpc.Channel channel) {
    io.grpc.stub.AbstractStub.StubFactory<EventStreamStub> factory =
      new io.grpc.stub.AbstractStub.StubFactory<EventStreamStub>() {
        @java.lang.Override
        public EventStreamStub newStub(io.grpc.Channel channel, io.grpc.CallOptions callOptions) {
          return new EventStreamStub(channel, callOptions);
        }
      };
    return EventStreamStub.newStub(factory, channel);
  }

  /**
   * Creates a new blocking-style stub that supports unary and streaming output calls on the service
   */
  public static EventStreamBlockingStub newBlockingStub(
      io.grpc.Channel channel) {
    io.grpc.stub.AbstractStub.StubFactory<EventStreamBlockingStub> factory =
      new io.grpc.stub.AbstractStub.StubFactory<EventStreamBlockingStub>() {
        @java.lang.Override
        public EventStreamBlockingStub newStub(io.grpc.Channel channel, io.grpc.CallOptions callOptions) {
          return new EventStreamBlockingStub(channel, callOptions);
        }
      };
    return EventStreamBlockingStub.newStub(factory, channel);
  }

  /**
   * Creates a new ListenableFuture-style stub that supports unary calls on the service
   */
  public static EventStreamFutureStub newFutureStub(
      io.grpc.Channel channel) {
    io.grpc.stub.AbstractStub.StubFactory<EventStreamFutureStub> factory =
      new io.grpc.stub.AbstractStub.StubFactory<EventStreamFutureStub>() {
        @java.lang.Override
        public EventStreamFutureStub newStub(io.grpc.Channel channel, io.grpc.CallOptions callOptions) {
          return new EventStreamFutureStub(channel, callOptions);
        }
      };
    return EventStreamFutureStub.newStub(factory, channel);
  }

  /**
   * <pre>
   * Server-streaming tick events: Subscribe sends tick 0 immediately,
   * then one TickEvent every 250 ms until the client cancels.
   * </pre>
   */
  public interface AsyncService {

    /**
     */
    default void subscribe(bench.events.Events.SubscribeRequest request,
        io.grpc.stub.StreamObserver<bench.events.Events.TickEvent> responseObserver) {
      io.grpc.stub.ServerCalls.asyncUnimplementedUnaryCall(getSubscribeMethod(), responseObserver);
    }

    /**
     */
    default void unary(bench.events.Events.UnaryRequest request,
        io.grpc.stub.StreamObserver<bench.events.Events.UnaryResponse> responseObserver) {
      io.grpc.stub.ServerCalls.asyncUnimplementedUnaryCall(getUnaryMethod(), responseObserver);
    }

    /**
     */
    default io.grpc.stub.StreamObserver<bench.events.Events.Chunk> upload(
        io.grpc.stub.StreamObserver<bench.events.Events.UploadSummary> responseObserver) {
      return io.grpc.stub.ServerCalls.asyncUnimplementedStreamingCall(getUploadMethod(), responseObserver);
    }
  }

  /**
   * Base class for the server implementation of the service EventStream.
   * <pre>
   * Server-streaming tick events: Subscribe sends tick 0 immediately,
   * then one TickEvent every 250 ms until the client cancels.
   * </pre>
   */
  public static abstract class EventStreamImplBase
      implements io.grpc.BindableService, AsyncService {

    @java.lang.Override public final io.grpc.ServerServiceDefinition bindService() {
      return EventStreamGrpc.bindService(this);
    }
  }

  /**
   * A stub to allow clients to do asynchronous rpc calls to service EventStream.
   * <pre>
   * Server-streaming tick events: Subscribe sends tick 0 immediately,
   * then one TickEvent every 250 ms until the client cancels.
   * </pre>
   */
  public static final class EventStreamStub
      extends io.grpc.stub.AbstractAsyncStub<EventStreamStub> {
    private EventStreamStub(
        io.grpc.Channel channel, io.grpc.CallOptions callOptions) {
      super(channel, callOptions);
    }

    @java.lang.Override
    protected EventStreamStub build(
        io.grpc.Channel channel, io.grpc.CallOptions callOptions) {
      return new EventStreamStub(channel, callOptions);
    }

    /**
     */
    public void subscribe(bench.events.Events.SubscribeRequest request,
        io.grpc.stub.StreamObserver<bench.events.Events.TickEvent> responseObserver) {
      io.grpc.stub.ClientCalls.asyncServerStreamingCall(
          getChannel().newCall(getSubscribeMethod(), getCallOptions()), request, responseObserver);
    }

    /**
     */
    public void unary(bench.events.Events.UnaryRequest request,
        io.grpc.stub.StreamObserver<bench.events.Events.UnaryResponse> responseObserver) {
      io.grpc.stub.ClientCalls.asyncUnaryCall(
          getChannel().newCall(getUnaryMethod(), getCallOptions()), request, responseObserver);
    }

    /**
     */
    public io.grpc.stub.StreamObserver<bench.events.Events.Chunk> upload(
        io.grpc.stub.StreamObserver<bench.events.Events.UploadSummary> responseObserver) {
      return io.grpc.stub.ClientCalls.asyncClientStreamingCall(
          getChannel().newCall(getUploadMethod(), getCallOptions()), responseObserver);
    }
  }

  /**
   * A stub to allow clients to do synchronous rpc calls to service EventStream.
   * <pre>
   * Server-streaming tick events: Subscribe sends tick 0 immediately,
   * then one TickEvent every 250 ms until the client cancels.
   * </pre>
   */
  public static final class EventStreamBlockingStub
      extends io.grpc.stub.AbstractBlockingStub<EventStreamBlockingStub> {
    private EventStreamBlockingStub(
        io.grpc.Channel channel, io.grpc.CallOptions callOptions) {
      super(channel, callOptions);
    }

    @java.lang.Override
    protected EventStreamBlockingStub build(
        io.grpc.Channel channel, io.grpc.CallOptions callOptions) {
      return new EventStreamBlockingStub(channel, callOptions);
    }

    /**
     */
    public java.util.Iterator<bench.events.Events.TickEvent> subscribe(
        bench.events.Events.SubscribeRequest request) {
      return io.grpc.stub.ClientCalls.blockingServerStreamingCall(
          getChannel(), getSubscribeMethod(), getCallOptions(), request);
    }

    /**
     */
    public bench.events.Events.UnaryResponse unary(bench.events.Events.UnaryRequest request) {
      return io.grpc.stub.ClientCalls.blockingUnaryCall(
          getChannel(), getUnaryMethod(), getCallOptions(), request);
    }
  }

  /**
   * A stub to allow clients to do ListenableFuture-style rpc calls to service EventStream.
   * <pre>
   * Server-streaming tick events: Subscribe sends tick 0 immediately,
   * then one TickEvent every 250 ms until the client cancels.
   * </pre>
   */
  public static final class EventStreamFutureStub
      extends io.grpc.stub.AbstractFutureStub<EventStreamFutureStub> {
    private EventStreamFutureStub(
        io.grpc.Channel channel, io.grpc.CallOptions callOptions) {
      super(channel, callOptions);
    }

    @java.lang.Override
    protected EventStreamFutureStub build(
        io.grpc.Channel channel, io.grpc.CallOptions callOptions) {
      return new EventStreamFutureStub(channel, callOptions);
    }

    /**
     */
    public com.google.common.util.concurrent.ListenableFuture<bench.events.Events.UnaryResponse> unary(
        bench.events.Events.UnaryRequest request) {
      return io.grpc.stub.ClientCalls.futureUnaryCall(
          getChannel().newCall(getUnaryMethod(), getCallOptions()), request);
    }
  }

  private static final int METHODID_SUBSCRIBE = 0;
  private static final int METHODID_UNARY = 1;
  private static final int METHODID_UPLOAD = 2;

  private static final class MethodHandlers<Req, Resp> implements
      io.grpc.stub.ServerCalls.UnaryMethod<Req, Resp>,
      io.grpc.stub.ServerCalls.ServerStreamingMethod<Req, Resp>,
      io.grpc.stub.ServerCalls.ClientStreamingMethod<Req, Resp>,
      io.grpc.stub.ServerCalls.BidiStreamingMethod<Req, Resp> {
    private final AsyncService serviceImpl;
    private final int methodId;

    MethodHandlers(AsyncService serviceImpl, int methodId) {
      this.serviceImpl = serviceImpl;
      this.methodId = methodId;
    }

    @java.lang.Override
    @java.lang.SuppressWarnings("unchecked")
    public void invoke(Req request, io.grpc.stub.StreamObserver<Resp> responseObserver) {
      switch (methodId) {
        case METHODID_SUBSCRIBE:
          serviceImpl.subscribe((bench.events.Events.SubscribeRequest) request,
              (io.grpc.stub.StreamObserver<bench.events.Events.TickEvent>) responseObserver);
          break;
        case METHODID_UNARY:
          serviceImpl.unary((bench.events.Events.UnaryRequest) request,
              (io.grpc.stub.StreamObserver<bench.events.Events.UnaryResponse>) responseObserver);
          break;
        default:
          throw new AssertionError();
      }
    }

    @java.lang.Override
    @java.lang.SuppressWarnings("unchecked")
    public io.grpc.stub.StreamObserver<Req> invoke(
        io.grpc.stub.StreamObserver<Resp> responseObserver) {
      switch (methodId) {
        case METHODID_UPLOAD:
          return (io.grpc.stub.StreamObserver<Req>) serviceImpl.upload(
              (io.grpc.stub.StreamObserver<bench.events.Events.UploadSummary>) responseObserver);
        default:
          throw new AssertionError();
      }
    }
  }

  public static final io.grpc.ServerServiceDefinition bindService(AsyncService service) {
    return io.grpc.ServerServiceDefinition.builder(getServiceDescriptor())
        .addMethod(
          getSubscribeMethod(),
          io.grpc.stub.ServerCalls.asyncServerStreamingCall(
            new MethodHandlers<
              bench.events.Events.SubscribeRequest,
              bench.events.Events.TickEvent>(
                service, METHODID_SUBSCRIBE)))
        .addMethod(
          getUnaryMethod(),
          io.grpc.stub.ServerCalls.asyncUnaryCall(
            new MethodHandlers<
              bench.events.Events.UnaryRequest,
              bench.events.Events.UnaryResponse>(
                service, METHODID_UNARY)))
        .addMethod(
          getUploadMethod(),
          io.grpc.stub.ServerCalls.asyncClientStreamingCall(
            new MethodHandlers<
              bench.events.Events.Chunk,
              bench.events.Events.UploadSummary>(
                service, METHODID_UPLOAD)))
        .build();
  }

  private static abstract class EventStreamBaseDescriptorSupplier
      implements io.grpc.protobuf.ProtoFileDescriptorSupplier, io.grpc.protobuf.ProtoServiceDescriptorSupplier {
    EventStreamBaseDescriptorSupplier() {}

    @java.lang.Override
    public com.google.protobuf.Descriptors.FileDescriptor getFileDescriptor() {
      return bench.events.Events.getDescriptor();
    }

    @java.lang.Override
    public com.google.protobuf.Descriptors.ServiceDescriptor getServiceDescriptor() {
      return getFileDescriptor().findServiceByName("EventStream");
    }
  }

  private static final class EventStreamFileDescriptorSupplier
      extends EventStreamBaseDescriptorSupplier {
    EventStreamFileDescriptorSupplier() {}
  }

  private static final class EventStreamMethodDescriptorSupplier
      extends EventStreamBaseDescriptorSupplier
      implements io.grpc.protobuf.ProtoMethodDescriptorSupplier {
    private final java.lang.String methodName;

    EventStreamMethodDescriptorSupplier(java.lang.String methodName) {
      this.methodName = methodName;
    }

    @java.lang.Override
    public com.google.protobuf.Descriptors.MethodDescriptor getMethodDescriptor() {
      return getServiceDescriptor().findMethodByName(methodName);
    }
  }

  private static volatile io.grpc.ServiceDescriptor serviceDescriptor;

  public static io.grpc.ServiceDescriptor getServiceDescriptor() {
    io.grpc.ServiceDescriptor result = serviceDescriptor;
    if (result == null) {
      synchronized (EventStreamGrpc.class) {
        result = serviceDescriptor;
        if (result == null) {
          serviceDescriptor = result = io.grpc.ServiceDescriptor.newBuilder(SERVICE_NAME)
              .setSchemaDescriptor(new EventStreamFileDescriptorSupplier())
              .addMethod(getSubscribeMethod())
              .addMethod(getUnaryMethod())
              .addMethod(getUploadMethod())
              .build();
        }
      }
    }
    return result;
  }
}
