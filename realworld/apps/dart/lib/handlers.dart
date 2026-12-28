import 'package:shelf_router/shelf_router.dart';

import 'app.dart';
import 'auth.dart';
import 'cache.dart';
import 'compute.dart';
import 'csv.dart';
import 'db.dart';
import 'graphql.dart';
import 'kdf.dart';
import 'media.dart';
import 'pgtypes.dart';
import 'qr.dart';
import 'range.dart';
import 'sse.dart';
import 'ws.dart';

void registerRoutes(Router router, App app) {
  router.get(
    '/links/<code>',
    (req, code) => getLink(app, req, {'code': code as String}),
  );
  router.post('/links', (req) => createLink(app, req, const {}));
  router.get('/top-links', (req) => topLinks(app, req, const {}));
  router.post('/batch-write', (req) => batchWrite(app, req, const {}));
  router.get('/queries', (req) => queries(app, req, const {}));
  router.post('/transfer', (req) => transfer(app, req, const {}));
  router.get('/fortunes', (req) => fortunes(app, req, const {}));
  router.get('/pg-types', (req) => pgTypes(app, req, const {}));
  router.get('/range', (req) => rangeScan(app, req, const {}));
  router.get('/cache/stats', (req) => cacheStats(app, req, const {}));
  router.get(
    '/cache/<code>',
    (req, code) => cacheLink(app, req, {'code': code as String}),
  );
  router.get('/auth/token', (req) => authToken(app, req, const {}));
  router.get('/auth', (req) => authVerify(app, req, const {}));
  router.post('/parse', (req) => parseItems(app, req, const {}));
  router.get('/large-json', (req) => largeJson(app, req, const {}));
  router.get('/nested', (req) => nested(app, req, const {}));
  router.get('/aggregate', (req) => aggregate(app, req, const {}));
  router.post('/hash', (req) => hashBody(app, req, const {}));
  router.get('/stream', (req) => streamData(app, req, const {}));
  router.get('/delay', (req) => delayHandler(app, req, const {}));
  router.post('/upload', (req) => handleUpload(app, req, const {}));
  router.post('/media', (req) => handleCreateMedia(app, req, const {}));
  router.get('/media/read', (req) => handleReadMedia(app, req, const {}));
  router.get('/static.bin', (req) => handleStaticFile(app, req, const {}));
  router.post('/csv-import', (req) => handleCsvImport(app, req, const {}));
  router.get('/csv-export', (req) => handleCsvExport(app, req, const {}));
  router.get('/qr', (req) => handleQr(app, req, const {}));
  router.post('/password', (req) => handlePassword(app, req, const {}));
  router.post('/argon2', (req) => handleArgon2(app, req, const {}));
  router.get('/events', (req) => events(app, req, const {}));
  router.get('/ws', (req) => wsTicks(app, req, const {}));
  router.get('/ws-broadcast', (req) => wsBroadcast(app, req, const {}));
  router.post('/graphql', (req) => graphqlHandler(app, req, const {}));
}
