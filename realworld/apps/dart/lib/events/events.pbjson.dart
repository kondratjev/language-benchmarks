// This is a generated file - do not edit.
//
// Generated from events.proto.

// @dart = 3.3

// ignore_for_file: annotate_overrides, camel_case_types, comment_references
// ignore_for_file: constant_identifier_names
// ignore_for_file: curly_braces_in_flow_control_structures
// ignore_for_file: deprecated_member_use_from_same_package, library_prefixes
// ignore_for_file: non_constant_identifier_names, prefer_relative_imports
// ignore_for_file: unused_import

import 'dart:convert' as $convert;
import 'dart:core' as $core;
import 'dart:typed_data' as $typed_data;

@$core.Deprecated('Use subscribeRequestDescriptor instead')
const SubscribeRequest$json = {
  '1': 'SubscribeRequest',
};

/// Descriptor for `SubscribeRequest`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List subscribeRequestDescriptor =
    $convert.base64Decode('ChBTdWJzY3JpYmVSZXF1ZXN0');

@$core.Deprecated('Use tickEventDescriptor instead')
const TickEvent$json = {
  '1': 'TickEvent',
  '2': [
    {'1': 'tick', '3': 1, '4': 1, '5': 3, '10': 'tick'},
  ],
};

/// Descriptor for `TickEvent`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List tickEventDescriptor =
    $convert.base64Decode('CglUaWNrRXZlbnQSEgoEdGljaxgBIAEoA1IEdGljaw==');

@$core.Deprecated('Use unaryRequestDescriptor instead')
const UnaryRequest$json = {
  '1': 'UnaryRequest',
  '2': [
    {'1': 'id', '3': 1, '4': 1, '5': 3, '10': 'id'},
    {'1': 'n', '3': 2, '4': 1, '5': 3, '10': 'n'},
  ],
};

/// Descriptor for `UnaryRequest`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List unaryRequestDescriptor = $convert.base64Decode(
    'CgxVbmFyeVJlcXVlc3QSDgoCaWQYASABKANSAmlkEgwKAW4YAiABKANSAW4=');

@$core.Deprecated('Use unaryResponseDescriptor instead')
const UnaryResponse$json = {
  '1': 'UnaryResponse',
  '2': [
    {'1': 'id', '3': 1, '4': 1, '5': 3, '10': 'id'},
    {'1': 'result', '3': 2, '4': 1, '5': 3, '10': 'result'},
  ],
};

/// Descriptor for `UnaryResponse`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List unaryResponseDescriptor = $convert.base64Decode(
    'Cg1VbmFyeVJlc3BvbnNlEg4KAmlkGAEgASgDUgJpZBIWCgZyZXN1bHQYAiABKANSBnJlc3VsdA'
    '==');

@$core.Deprecated('Use chunkDescriptor instead')
const Chunk$json = {
  '1': 'Chunk',
  '2': [
    {'1': 'n', '3': 1, '4': 1, '5': 3, '10': 'n'},
  ],
};

/// Descriptor for `Chunk`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List chunkDescriptor =
    $convert.base64Decode('CgVDaHVuaxIMCgFuGAEgASgDUgFu');

@$core.Deprecated('Use uploadSummaryDescriptor instead')
const UploadSummary$json = {
  '1': 'UploadSummary',
  '2': [
    {'1': 'count', '3': 1, '4': 1, '5': 3, '10': 'count'},
    {'1': 'sum', '3': 2, '4': 1, '5': 3, '10': 'sum'},
  ],
};

/// Descriptor for `UploadSummary`. Decode as a `google.protobuf.DescriptorProto`.
final $typed_data.Uint8List uploadSummaryDescriptor = $convert.base64Decode(
    'Cg1VcGxvYWRTdW1tYXJ5EhQKBWNvdW50GAEgASgDUgVjb3VudBIQCgNzdW0YAiABKANSA3N1bQ'
    '==');
