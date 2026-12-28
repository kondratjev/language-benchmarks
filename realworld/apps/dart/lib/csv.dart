import 'dart:convert';
import 'dart:typed_data';

import 'package:csv/csv.dart';
import 'package:shelf/shelf.dart';
import 'package:shelf_multipart/shelf_multipart.dart';

import 'app.dart';

Response _json(int status, String body) =>
    Response(status, body: body, headers: {'content-type': 'application/json'});

// ---- CSV parsing (package:csv) -------------------------------------------

/// Parses CSV text via package:csv (RFC4180 quoting, CRLF/LF endings).
List<List<String>> parseCsv(String text) {
  final rows = CsvDecoder(fieldDelimiter: ',').convert(text);
  return [
    for (final row in rows) [for (final field in row) field.toString()],
  ];
}

// ---- import --------------------------------------------------------------

Future<Response> handleCsvImport(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final form = req.formData();
  if (form == null) return _json(400, '{"error":"bad request"}');
  Uint8List? fileBytes;
  try {
    await for (final data in form.formData) {
      if (data.name == 'file') fileBytes = await data.part.readBytes();
    }
  } catch (_) {
    return _json(400, '{"error":"bad request"}');
  }
  if (fileBytes == null) return _json(400, '{"error":"bad request"}');

  final List<List<String>> rows;
  try {
    rows = parseCsv(utf8.decode(fileBytes));
  } catch (_) {
    return _json(400, '{"error":"bad csv"}');
  }
  if (rows.isEmpty) return _json(400, '{"error":"bad request"}');

  final hdr = rows[0];
  if (hdr.length != 4 ||
      hdr[0] != 'id' ||
      hdr[1] != 'name' ||
      hdr[2] != 'quote' ||
      hdr[3] != 'note') {
    return _json(400, '{"error":"bad header"}');
  }

  var checksum = 0;
  final dataRows = <({int id, String name, String quote, String note})>[];
  for (final rec in rows.sublist(1)) {
    if (rec.length != 4) return _json(400, '{"error":"bad row"}');
    final id = int.tryParse(rec[0]);
    if (id == null) return _json(400, '{"error":"bad row"}');
    checksum += id;
    dataRows.add((id: id, name: rec[1], quote: rec[2], note: rec[3]));
  }

  try {
    const batchSize = 1000;
    for (var start = 0; start < dataRows.length; start += batchSize) {
      final end = start + batchSize < dataRows.length
          ? start + batchSize
          : dataRows.length;
      final params = <Object?>[];
      final values = StringBuffer();
      for (var r = start; r < end; r++) {
        if (r > start) values.write(',');
        final row = dataRows[r];
        final base = params.length;
        values.write(
          '(\$${base + 1},\$${base + 2},\$${base + 3},\$${base + 4})',
        );
        params.addAll([row.id, row.name, row.quote, row.note]);
      }
      await app.pg.execute(
        'INSERT INTO csv_items(id, name, quote, note) VALUES $values '
        'ON CONFLICT (id) DO NOTHING',
        parameters: params,
      );
    }
  } catch (_) {
    return _json(500, '{"error":"db error"}');
  }

  return _json(
    200,
    jsonEncode({'rows': dataRows.length, 'checksum': checksum}),
  );
}

// ---- export (mirrors Go csvRow/csvField exactly) -------------------------

List<String> _csvRow(int i) {
  final String quote;
  if (i % 997 == 0) {
    quote = 'he said "hi, there"';
  } else if (i % 991 == 0) {
    quote = 'line1\nline2';
  } else {
    quote = 'quote-$i';
  }
  final note = i % 991 == 0 ? 'multi,part' : 'note-$i';
  return ['$i', 'user-$i', quote, note];
}

String _csvField(String f) {
  if (f.contains(',') ||
      f.contains('"') ||
      f.contains('\r') ||
      f.contains('\n')) {
    return '"${f.replaceAll('"', '""')}"';
  }
  return f;
}

Future<Response> handleCsvExport(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final b = StringBuffer('id,name,quote,note\r\n');
  for (var i = 1; i <= 10000; i++) {
    final row = _csvRow(i);
    for (var j = 0; j < row.length; j++) {
      if (j > 0) b.write(',');
      b.write(_csvField(row[j]));
    }
    b.write('\r\n');
  }
  final bytes = Uint8List.fromList(utf8.encode(b.toString()));
  return Response(
    200,
    body: bytes,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-length': '${bytes.length}',
    },
  );
}
