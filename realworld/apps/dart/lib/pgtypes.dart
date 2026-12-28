import 'dart:convert';

import 'package:postgres/postgres.dart';
import 'package:shelf/shelf.dart';

import 'app.dart';

String _p2(int v) => v.toString().padLeft(2, '0');
String _p3(int v) => v.toString().padLeft(3, '0');
String _p4(int v) => v.toString().padLeft(4, '0');

String _date(DateTime d) => '${_p4(d.year)}-${_p2(d.month)}-${_p2(d.day)}';

String _ts(DateTime d) =>
    '${_date(d)}T${_p2(d.hour)}:${_p2(d.minute)}:${_p2(d.second)}.${_p3(d.millisecond)}';

// Go's json.Encoder escapes <>& as \u003c/\u003e/\u0026.
String _goEscape(String s) => s
    .replaceAll('<', r'\u003c')
    .replaceAll('>', r'\u003e')
    .replaceAll('&', r'\u0026')
    .replaceAll(String.fromCharCode(0x2028), r'\u2028')
    .replaceAll(String.fromCharCode(0x2029), r'\u2029');

Future<Response> pgTypes(
  App app,
  Request req,
  Map<String, String> params,
) async {
  final Result result;
  try {
    result = await app.pg.execute(
      Sql(
        '''
		SELECT i::smallint, i::integer, (1234567890123)::bigint + i,
			(12345.670)::numeric(14,3), 1.5::real, -0.125::double precision, true,
			'txt-' || i::text, ('vc-' || i::text)::varchar(20), 'ab'::char(8),
			'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'::uuid,
			date '2024-02-29', timestamp '2024-02-29 12:34:56.789',
			timestamptz '2024-02-29 12:34:56.789+00',
			'{"k":1,"arr":[1,2],"s":"é"}'::jsonb,
			ARRAY[1,-2,i]::integer[], ARRAY['a','b,c','d"e']::text[],
			'\\xdeadbeef'::bytea
		FROM generate_series(1, \$1) AS i''',
        types: const [Type.integer],
      ),
      parameters: const [50],
    );
  } catch (_) {
    return Response(
      500,
      body: '{"error":"db error"}',
      headers: const {'content-type': 'application/json'},
    );
  }
  final b = StringBuffer('[');
  try {
    for (var r = 0; r < result.length; r++) {
      final row = result[r];
      if (r > 0) b.write(',');
      // postgres 3.x decoding: ints -> int, numeric -> String (raw, scale
      // preserved), real/double -> double, bool -> bool, text/varchar/char/
      // uuid -> String (char padding preserved), date/timestamp/timestamptz
      // -> DateTime, jsonb -> decoded Dart value (key order preserved),
      // arrays -> List, bytea -> List<int>.
      final numRaw = row[3] is String ? row[3] as String : '${row[3]}';
      final jsRaw = row[14];
      final js = jsRaw is String ? jsonDecode(jsRaw) : jsRaw;
      final byBytes = row[17] as List<int>;
      final by =
          '\\x${byBytes.map((v) => v.toRadixString(16).padLeft(2, '0')).join()}';
      b.write(
        '{'
        '"i2":${jsonEncode((row[0] as num).toInt())},'
        '"i4":${jsonEncode((row[1] as num).toInt())},'
        '"i8":${jsonEncode((row[2] as num).toInt())},'
        '"num":$numRaw,'
        '"f4":${jsonEncode((row[4] as num).toDouble())},'
        '"f8":${jsonEncode((row[5] as num).toDouble())},'
        '"b":${jsonEncode(row[6] as bool)},'
        '"txt":${jsonEncode(row[7] as String)},'
        '"vc":${jsonEncode(row[8] as String)},'
        '"bp":${jsonEncode(row[9] as String)},'
        '"uu":${jsonEncode((row[10] as String).toLowerCase())},'
        '"d":${jsonEncode(_date(row[11] as DateTime))},'
        '"ts":${jsonEncode(_ts(row[12] as DateTime))},'
        '"tstz":${jsonEncode('${_ts((row[13] as DateTime).toUtc())}Z')},'
        '"js":${jsonEncode(js)},'
        '"ia":${jsonEncode(row[15])},'
        '"ta":${jsonEncode(row[16])},'
        '"by":${jsonEncode(by)}'
        '}',
      );
    }
  } catch (_) {
    return Response(
      500,
      body: '{"error":"db error"}',
      headers: const {'content-type': 'application/json'},
    );
  }
  b.write(']\n');
  return Response(
    200,
    body: _goEscape(b.toString()),
    headers: const {'content-type': 'application/json'},
  );
}
