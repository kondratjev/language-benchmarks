// This is a generated file - do not edit.
//
// Generated from events.proto.

// @dart = 3.3

// ignore_for_file: annotate_overrides, camel_case_types, comment_references
// ignore_for_file: constant_identifier_names
// ignore_for_file: curly_braces_in_flow_control_structures
// ignore_for_file: deprecated_member_use_from_same_package, library_prefixes
// ignore_for_file: non_constant_identifier_names, prefer_relative_imports

import 'dart:core' as $core;

import 'package:fixnum/fixnum.dart' as $fixnum;
import 'package:protobuf/protobuf.dart' as $pb;

export 'package:protobuf/protobuf.dart' show GeneratedMessageGenericExtensions;

class SubscribeRequest extends $pb.GeneratedMessage {
  factory SubscribeRequest() => SubscribeRequest._();

  SubscribeRequest._();

  factory SubscribeRequest.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      SubscribeRequest()..mergeFromBuffer(data, registry);
  factory SubscribeRequest.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      SubscribeRequest()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'SubscribeRequest',
      package: const $pb.PackageName(_omitMessageNames ? '' : 'bench.events'),
      createEmptyInstance: SubscribeRequest.$_createMessage)
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  SubscribeRequest clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  SubscribeRequest copyWith(void Function(SubscribeRequest) updates) =>
      super.copyWith((message) => updates(message as SubscribeRequest))
          as SubscribeRequest;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  @$core.Deprecated('Use SubscribeRequest() / SubscribeRequest.new instead')
  static SubscribeRequest create() => SubscribeRequest._();
  static $pb.GeneratedMessage $_createMessage() => SubscribeRequest._();
  @$core.override
  SubscribeRequest createEmptyInstance() => SubscribeRequest._();
  @$core.pragma('dart2js:noInline')
  static SubscribeRequest getDefault() =>
      _defaultInstance ??= $pb.GeneratedMessage.$_defaultFor<SubscribeRequest>(
          SubscribeRequest.$_createMessage);
  static SubscribeRequest? _defaultInstance;
}

class TickEvent extends $pb.GeneratedMessage {
  factory TickEvent({
    $fixnum.Int64? tick,
  }) {
    final result = TickEvent._();
    if (tick != null) result.tick = tick;
    return result;
  }

  TickEvent._();

  factory TickEvent.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      TickEvent()..mergeFromBuffer(data, registry);
  factory TickEvent.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      TickEvent()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'TickEvent',
      package: const $pb.PackageName(_omitMessageNames ? '' : 'bench.events'),
      createEmptyInstance: TickEvent.$_createMessage)
    ..aInt64(1, _omitFieldNames ? '' : 'tick')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  TickEvent clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  TickEvent copyWith(void Function(TickEvent) updates) =>
      super.copyWith((message) => updates(message as TickEvent)) as TickEvent;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  @$core.Deprecated('Use TickEvent() / TickEvent.new instead')
  static TickEvent create() => TickEvent._();
  static $pb.GeneratedMessage $_createMessage() => TickEvent._();
  @$core.override
  TickEvent createEmptyInstance() => TickEvent._();
  @$core.pragma('dart2js:noInline')
  static TickEvent getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<TickEvent>(TickEvent.$_createMessage);
  static TickEvent? _defaultInstance;

  @$pb.TagNumber(1)
  $fixnum.Int64 get tick => $_getI64(0);
  @$pb.TagNumber(1)
  set tick($fixnum.Int64 value) => $_setInt64(0, value);
  @$pb.TagNumber(1)
  $core.bool hasTick() => $_has(0);
  @$pb.TagNumber(1)
  void clearTick() => $_clearField(1);
}

/// Unary call: result = id * 31 + n (computed by server).
class UnaryRequest extends $pb.GeneratedMessage {
  factory UnaryRequest({
    $fixnum.Int64? id,
    $fixnum.Int64? n,
  }) {
    final result = UnaryRequest._();
    if (id != null) result.id = id;
    if (n != null) result.n = n;
    return result;
  }

  UnaryRequest._();

  factory UnaryRequest.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      UnaryRequest()..mergeFromBuffer(data, registry);
  factory UnaryRequest.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      UnaryRequest()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'UnaryRequest',
      package: const $pb.PackageName(_omitMessageNames ? '' : 'bench.events'),
      createEmptyInstance: UnaryRequest.$_createMessage)
    ..aInt64(1, _omitFieldNames ? '' : 'id')
    ..aInt64(2, _omitFieldNames ? '' : 'n')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  UnaryRequest clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  UnaryRequest copyWith(void Function(UnaryRequest) updates) =>
      super.copyWith((message) => updates(message as UnaryRequest))
          as UnaryRequest;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  @$core.Deprecated('Use UnaryRequest() / UnaryRequest.new instead')
  static UnaryRequest create() => UnaryRequest._();
  static $pb.GeneratedMessage $_createMessage() => UnaryRequest._();
  @$core.override
  UnaryRequest createEmptyInstance() => UnaryRequest._();
  @$core.pragma('dart2js:noInline')
  static UnaryRequest getDefault() =>
      _defaultInstance ??= $pb.GeneratedMessage.$_defaultFor<UnaryRequest>(
          UnaryRequest.$_createMessage);
  static UnaryRequest? _defaultInstance;

  @$pb.TagNumber(1)
  $fixnum.Int64 get id => $_getI64(0);
  @$pb.TagNumber(1)
  set id($fixnum.Int64 value) => $_setInt64(0, value);
  @$pb.TagNumber(1)
  $core.bool hasId() => $_has(0);
  @$pb.TagNumber(1)
  void clearId() => $_clearField(1);

  @$pb.TagNumber(2)
  $fixnum.Int64 get n => $_getI64(1);
  @$pb.TagNumber(2)
  set n($fixnum.Int64 value) => $_setInt64(1, value);
  @$pb.TagNumber(2)
  $core.bool hasN() => $_has(1);
  @$pb.TagNumber(2)
  void clearN() => $_clearField(2);
}

class UnaryResponse extends $pb.GeneratedMessage {
  factory UnaryResponse({
    $fixnum.Int64? id,
    $fixnum.Int64? result,
  }) {
    final result$ = UnaryResponse._();
    if (id != null) result$.id = id;
    if (result != null) result$.result = result;
    return result$;
  }

  UnaryResponse._();

  factory UnaryResponse.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      UnaryResponse()..mergeFromBuffer(data, registry);
  factory UnaryResponse.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      UnaryResponse()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'UnaryResponse',
      package: const $pb.PackageName(_omitMessageNames ? '' : 'bench.events'),
      createEmptyInstance: UnaryResponse.$_createMessage)
    ..aInt64(1, _omitFieldNames ? '' : 'id')
    ..aInt64(2, _omitFieldNames ? '' : 'result')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  UnaryResponse clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  UnaryResponse copyWith(void Function(UnaryResponse) updates) =>
      super.copyWith((message) => updates(message as UnaryResponse))
          as UnaryResponse;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  @$core.Deprecated('Use UnaryResponse() / UnaryResponse.new instead')
  static UnaryResponse create() => UnaryResponse._();
  static $pb.GeneratedMessage $_createMessage() => UnaryResponse._();
  @$core.override
  UnaryResponse createEmptyInstance() => UnaryResponse._();
  @$core.pragma('dart2js:noInline')
  static UnaryResponse getDefault() =>
      _defaultInstance ??= $pb.GeneratedMessage.$_defaultFor<UnaryResponse>(
          UnaryResponse.$_createMessage);
  static UnaryResponse? _defaultInstance;

  @$pb.TagNumber(1)
  $fixnum.Int64 get id => $_getI64(0);
  @$pb.TagNumber(1)
  set id($fixnum.Int64 value) => $_setInt64(0, value);
  @$pb.TagNumber(1)
  $core.bool hasId() => $_has(0);
  @$pb.TagNumber(1)
  void clearId() => $_clearField(1);

  @$pb.TagNumber(2)
  $fixnum.Int64 get result => $_getI64(1);
  @$pb.TagNumber(2)
  set result($fixnum.Int64 value) => $_setInt64(1, value);
  @$pb.TagNumber(2)
  $core.bool hasResult() => $_has(1);
  @$pb.TagNumber(2)
  void clearResult() => $_clearField(2);
}

/// Client-streaming upload: server counts chunks and sums n.
class Chunk extends $pb.GeneratedMessage {
  factory Chunk({
    $fixnum.Int64? n,
  }) {
    final result = Chunk._();
    if (n != null) result.n = n;
    return result;
  }

  Chunk._();

  factory Chunk.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      Chunk()..mergeFromBuffer(data, registry);
  factory Chunk.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      Chunk()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'Chunk',
      package: const $pb.PackageName(_omitMessageNames ? '' : 'bench.events'),
      createEmptyInstance: Chunk.$_createMessage)
    ..aInt64(1, _omitFieldNames ? '' : 'n')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Chunk clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  Chunk copyWith(void Function(Chunk) updates) =>
      super.copyWith((message) => updates(message as Chunk)) as Chunk;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  @$core.Deprecated('Use Chunk() / Chunk.new instead')
  static Chunk create() => Chunk._();
  static $pb.GeneratedMessage $_createMessage() => Chunk._();
  @$core.override
  Chunk createEmptyInstance() => Chunk._();
  @$core.pragma('dart2js:noInline')
  static Chunk getDefault() => _defaultInstance ??=
      $pb.GeneratedMessage.$_defaultFor<Chunk>(Chunk.$_createMessage);
  static Chunk? _defaultInstance;

  @$pb.TagNumber(1)
  $fixnum.Int64 get n => $_getI64(0);
  @$pb.TagNumber(1)
  set n($fixnum.Int64 value) => $_setInt64(0, value);
  @$pb.TagNumber(1)
  $core.bool hasN() => $_has(0);
  @$pb.TagNumber(1)
  void clearN() => $_clearField(1);
}

class UploadSummary extends $pb.GeneratedMessage {
  factory UploadSummary({
    $fixnum.Int64? count,
    $fixnum.Int64? sum,
  }) {
    final result = UploadSummary._();
    if (count != null) result.count = count;
    if (sum != null) result.sum = sum;
    return result;
  }

  UploadSummary._();

  factory UploadSummary.fromBuffer($core.List<$core.int> data,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      UploadSummary()..mergeFromBuffer(data, registry);
  factory UploadSummary.fromJson($core.String json,
          [$pb.ExtensionRegistry registry = $pb.ExtensionRegistry.EMPTY]) =>
      UploadSummary()..mergeFromJson(json, registry);

  static final $pb.BuilderInfo _i = $pb.BuilderInfo(
      _omitMessageNames ? '' : 'UploadSummary',
      package: const $pb.PackageName(_omitMessageNames ? '' : 'bench.events'),
      createEmptyInstance: UploadSummary.$_createMessage)
    ..aInt64(1, _omitFieldNames ? '' : 'count')
    ..aInt64(2, _omitFieldNames ? '' : 'sum')
    ..hasRequiredFields = false;

  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  UploadSummary clone() => deepCopy();
  @$core.Deprecated('See https://github.com/google/protobuf.dart/issues/998.')
  UploadSummary copyWith(void Function(UploadSummary) updates) =>
      super.copyWith((message) => updates(message as UploadSummary))
          as UploadSummary;

  @$core.override
  $pb.BuilderInfo get info_ => _i;

  @$core.pragma('dart2js:noInline')
  @$core.Deprecated('Use UploadSummary() / UploadSummary.new instead')
  static UploadSummary create() => UploadSummary._();
  static $pb.GeneratedMessage $_createMessage() => UploadSummary._();
  @$core.override
  UploadSummary createEmptyInstance() => UploadSummary._();
  @$core.pragma('dart2js:noInline')
  static UploadSummary getDefault() =>
      _defaultInstance ??= $pb.GeneratedMessage.$_defaultFor<UploadSummary>(
          UploadSummary.$_createMessage);
  static UploadSummary? _defaultInstance;

  @$pb.TagNumber(1)
  $fixnum.Int64 get count => $_getI64(0);
  @$pb.TagNumber(1)
  set count($fixnum.Int64 value) => $_setInt64(0, value);
  @$pb.TagNumber(1)
  $core.bool hasCount() => $_has(0);
  @$pb.TagNumber(1)
  void clearCount() => $_clearField(1);

  @$pb.TagNumber(2)
  $fixnum.Int64 get sum => $_getI64(1);
  @$pb.TagNumber(2)
  set sum($fixnum.Int64 value) => $_setInt64(1, value);
  @$pb.TagNumber(2)
  $core.bool hasSum() => $_has(1);
  @$pb.TagNumber(2)
  void clearSum() => $_clearField(2);
}

const $core.bool _omitFieldNames =
    $core.bool.fromEnvironment('protobuf.omit_field_names');
const $core.bool _omitMessageNames =
    $core.bool.fromEnvironment('protobuf.omit_message_names');
