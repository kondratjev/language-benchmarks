// This is a generated file - do not edit.
//
// Generated from events.proto.

// @dart = 3.3

// ignore_for_file: annotate_overrides, camel_case_types, comment_references
// ignore_for_file: constant_identifier_names
// ignore_for_file: curly_braces_in_flow_control_structures
// ignore_for_file: deprecated_member_use_from_same_package, library_prefixes
// ignore_for_file: non_constant_identifier_names, prefer_relative_imports

import 'dart:async' as $async;
import 'dart:core' as $core;

import 'package:grpc/service_api.dart' as $grpc;
import 'package:protobuf/protobuf.dart' as $pb;

import 'events.pb.dart' as $0;

export 'events.pb.dart';

/// Server-streaming tick events: Subscribe sends tick 0 immediately,
/// then one TickEvent every 250 ms until the client cancels.
@$pb.GrpcServiceName('bench.events.EventStream')
class EventStreamClient extends $grpc.Client {
  /// The hostname for this service.
  static const $core.String defaultHost = '';

  /// OAuth scopes needed for the client.
  static const $core.List<$core.String> oauthScopes = [
    '',
  ];

  EventStreamClient(super.channel, {super.options, super.interceptors});

  $grpc.ResponseStream<$0.TickEvent> subscribe(
    $0.SubscribeRequest request, {
    $grpc.CallOptions? options,
  }) {
    return $createStreamingCall(
        _$subscribe, $async.Stream.fromIterable([request]),
        options: options);
  }

  $grpc.ResponseFuture<$0.UnaryResponse> unary(
    $0.UnaryRequest request, {
    $grpc.CallOptions? options,
  }) {
    return $createUnaryCall(_$unary, request, options: options);
  }

  $grpc.ResponseFuture<$0.UploadSummary> upload(
    $async.Stream<$0.Chunk> request, {
    $grpc.CallOptions? options,
  }) {
    return $createStreamingCall(_$upload, request, options: options).single;
  }

  // method descriptors

  static final _$subscribe =
      $grpc.ClientMethod<$0.SubscribeRequest, $0.TickEvent>(
          '/bench.events.EventStream/Subscribe',
          ($0.SubscribeRequest value) => value.writeToBuffer(),
          $0.TickEvent.fromBuffer);
  static final _$unary = $grpc.ClientMethod<$0.UnaryRequest, $0.UnaryResponse>(
      '/bench.events.EventStream/Unary',
      ($0.UnaryRequest value) => value.writeToBuffer(),
      $0.UnaryResponse.fromBuffer);
  static final _$upload = $grpc.ClientMethod<$0.Chunk, $0.UploadSummary>(
      '/bench.events.EventStream/Upload',
      ($0.Chunk value) => value.writeToBuffer(),
      $0.UploadSummary.fromBuffer);
}

@$pb.GrpcServiceName('bench.events.EventStream')
abstract class EventStreamServiceBase extends $grpc.Service {
  $core.String get $name => 'bench.events.EventStream';

  EventStreamServiceBase() {
    $addMethod($grpc.ServiceMethod<$0.SubscribeRequest, $0.TickEvent>(
        'Subscribe',
        subscribe_Pre,
        false,
        true,
        ($core.List<$core.int> value) => $0.SubscribeRequest.fromBuffer(value),
        ($0.TickEvent value) => value.writeToBuffer()));
    $addMethod($grpc.ServiceMethod<$0.UnaryRequest, $0.UnaryResponse>(
        'Unary',
        unary_Pre,
        false,
        false,
        ($core.List<$core.int> value) => $0.UnaryRequest.fromBuffer(value),
        ($0.UnaryResponse value) => value.writeToBuffer()));
    $addMethod($grpc.ServiceMethod<$0.Chunk, $0.UploadSummary>(
        'Upload',
        upload,
        true,
        false,
        ($core.List<$core.int> value) => $0.Chunk.fromBuffer(value),
        ($0.UploadSummary value) => value.writeToBuffer()));
  }

  $async.Stream<$0.TickEvent> subscribe_Pre($grpc.ServiceCall $call,
      $async.Future<$0.SubscribeRequest> $request) async* {
    yield* subscribe($call, await $request);
  }

  $async.Stream<$0.TickEvent> subscribe(
      $grpc.ServiceCall call, $0.SubscribeRequest request);

  $async.Future<$0.UnaryResponse> unary_Pre(
      $grpc.ServiceCall $call, $async.Future<$0.UnaryRequest> $request) async {
    return unary($call, await $request);
  }

  $async.Future<$0.UnaryResponse> unary(
      $grpc.ServiceCall call, $0.UnaryRequest request);

  $async.Future<$0.UploadSummary> upload(
      $grpc.ServiceCall call, $async.Stream<$0.Chunk> request);
}
