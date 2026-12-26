import 'package:cattle_tag/data.dart';
import 'package:cattle_tag/herd.dart';
import 'package:cattle_tag/kit/api.dart';
import 'package:cattle_tag/kit/session.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

import 'fake.dart';

Json fields(String eid, [Json more = const {}]) => {for (final k in fieldNames) k: null, 'eid': eid, 'vetId': 'u1', 'appliedAt': '2026-12-20T15:00:00.000Z', ...more};
const a1 = '840003000000001', a2 = '840003000000002', a3 = '840003000000003';

/// Keeps the rules of the real server: versions, live numbers, and one answer per record.
class Clinic {
  final records = <String, Json>{};
  int seq = 0;
  bool up = true;
  String role = 'VET';

  /// Handles the next upload, then loses the answer on the way back.
  bool loseAnswer = false;
  Future<void> Function()? during;
  Json put(String id, Json f, int version, {String? voided}) => records[id] = {...f, 'id': id, 'version': version, 'voidedAt': voided, 'syncSeq': ++seq, 'premises': null};
  Json _one(Json x) {
    final id = x['id'] as String, f = x['fields'] as Json, cur = records[id];
    bool same(Json c) => fieldNames.every((k) => c[k] == f[k]);
    if (cur == null) {
      final live = records.values.where((r) => r['eid'] == f['eid'] && r['voidedAt'] == null).firstOrNull;
      return live != null ? {'id': id, 'status': 'duplicate', 'record': live, 'message': 'Tag ${f['eid']} is already recorded'} : {'id': id, 'status': 'created', 'record': put(id, f, 1)};
    }
    if (same(cur)) return {'id': id, 'status': 'unchanged', 'record': cur};
    if (cur['version'] != x['baseVersion']) return {'id': id, 'status': 'conflict', 'record': cur, 'message': 'This record was changed at the clinic after you last synced'};
    return {'id': id, 'status': 'updated', 'record': put(id, f, (cur['version'] as int) + 1)};
  }

  Future<T> _on<T>(T Function() f) async => up ? f() : throw NoSignal();
  Map<String, Object> get routes => {
        'POST /v1/auth/refresh': (Call _) => _on(() => session(person(role))),
        'POST /v1/sync/push': (Call c) => _on(() => c).then((_) async {
              final r = [for (final x in (c.body as Map)['items'] as List) _one(x as Json)];
              await during?.call();
              if (loseAnswer) {
                loseAnswer = false;
                throw NoSignal();
              }
              return {'results': r};
            }),
        'GET /v1/sync/pull': (Call c) => _on(() {
              final since = int.parse(c.path.split('since=').last), r = records.values.where((r) => (r['syncSeq'] as int) > since).toList()..sort((a, b) => (a['syncSeq'] as int) - (b['syncSeq'] as int));
              return {'records': r, 'cursor': r.isEmpty ? since : r.last['syncSeq'], 'more': false};
            }),
        'GET /v1/vets': (Call _) => _on(() => [{'id': 'u1', 'name': 'Dr. Lee'}]),
        'GET /v1/premises': (Call _) => _on(() => [{'id': 'p1', 'ownerName': 'Bill Ray', 'name': 'North pasture', 'code': '00DEMO1'}]),
        'GET /v1/requests': (Call _) => _on(() => <Object>[]),
      };
}

const user = '{"id":"u1","name":"Dr. Lee","role":"VET"}';
Future<Database> memory(String _) => databaseFactoryFfi.openDatabase(inMemoryDatabasePath, options: OpenDatabaseOptions(version: Herd.schema, onCreate: Herd.create, singleInstance: false));

void main() {
  sqfliteFfiInit();
  group('syncing', () {
    late Clinic clinic;
    late ProviderContainer c;
    late Herd herd;
    late FakeServer server;
    Future<void> sync() => c.read(syncProvider.notifier).now();
    setUp(() async {
      clinic = Clinic();
      server = FakeServer(clinic.routes);
      c = ProviderContainer(retry: (_, _) => null, overrides: [apiProvider.overrideWithValue(Api('http://api.test', MemoryVault({Api.refreshKey: 'r', 'user': user}), client: server.client, wait: Duration.zero)), openDbProvider.overrideWithValue(memory)]);
      c.listen(sessionProvider, (_, _) {});
      while (c.read(sessionProvider) is! SignedIn) {
        await Future<void>.delayed(const Duration(milliseconds: 1));
      }
      c.listen(syncProvider, (_, _) {});
      herd = await c.read(herdProvider.future);
      await Future<void>.delayed(const Duration(milliseconds: 20));
      await sync();
    });
    tearDown(() => c.dispose());

    test('keeps work done without signal and sends it later', () async {
      clinic.up = false;
      final t = await herd.add(fields(a1));
      await sync();
      expect(c.read(syncProvider).offline, isTrue);
      expect((await herd.counts()).waiting, 1);
      clinic.up = true;
      await sync();
      expect((await herd.find(t.id))!.sync, Sync.synced);
      expect(clinic.records.keys, [t.id]);
    });
    test('a lost answer never makes a second record', () async {
      final t = await herd.add(fields(a1));
      clinic.loseAnswer = true;
      await sync();
      expect((await herd.find(t.id))!.sync, Sync.waiting);
      await sync();
      expect((await herd.find(t.id))!.sync, Sync.synced);
      expect((clinic.records.length, clinic.records[t.id]!['version']), (1, 1));
    });
    test('an edit made while the record is on its way is kept and sent next', () async {
      final t = await herd.add(fields(a1));
      clinic.during = () async {
        clinic.during = null;
        await herd.edit(t.id, fields(a1, {'breed': 'Angus'}));
      };
      await sync();
      expect(clinic.records[t.id], allOf(containsPair('breed', 'Angus'), containsPair('version', 2)));
      expect((await herd.find(t.id))!.sync, Sync.synced);
    });
    test('changes on both sides wait for a decision, and nothing is overwritten before it', () async {
      final t = await herd.add(fields(a1));
      await sync();
      clinic.put(t.id, fields(a1, {'breed': 'Hereford'}), 2);
      await herd.edit(t.id, fields(a1, {'breed': 'Angus'}));
      await sync();
      final x = (await herd.find(t.id))!;
      expect((x.sync, x.fields['breed'], x.server!['breed'], clinic.records[t.id]!['breed']), (Sync.conflict, 'Angus', 'Hereford', 'Hereford'));
      await expectLater(herd.edit(t.id, fields(a1)), throwsA(isA<ApiError>()));
      await herd.keepMine(t.id);
      await sync();
      expect((clinic.records[t.id]!['breed'], clinic.records[t.id]!['version'], (await herd.find(t.id))!.sync), ('Angus', 3, Sync.synced));
      clinic.put(t.id, fields(a1, {'breed': 'Jersey'}), 4);
      await herd.edit(t.id, fields(a1, {'breed': 'Holstein'}));
      await sync();
      await herd.useClinics(t.id);
      expect((await herd.find(t.id))!.fields['breed'], 'Jersey');
    });
    test('after a lost answer, a web edit and a phone edit meet as a conflict, not an overwrite', () async {
      final t = await herd.add(fields(a1));
      clinic.loseAnswer = true;
      await sync();
      clinic.put(t.id, fields(a1, {'breed': 'Hereford'}), 2);
      await herd.edit(t.id, fields(a1, {'breed': 'Angus'}));
      await sync();
      expect((await herd.find(t.id))!.sync, Sync.conflict);
      expect(clinic.records[t.id]!['breed'], 'Hereford');
    });
    test('a number recorded by a colleague is reported, then dropped or fixed', () async {
      clinic.up = false;
      final mine = await herd.add(fields(a1)), other = await herd.add(fields(a2));
      clinic
        ..up = true
        ..put('w1', fields(a1), 1)
        ..put('w2', fields(a2), 1);
      await sync();
      expect((await herd.find(mine.id))!.sync, Sync.duplicate);
      await herd.useClinics(mine.id);
      expect(await herd.find(mine.id), isNull);
      await herd.edit(other.id, fields(a3));
      await sync();
      expect((await herd.find(other.id))!.sync, Sync.synced);
      expect(clinic.records, hasLength(3));
    });
    test('refuses the same number twice on one phone, and frees it once voided', () async {
      final t = await herd.add(fields(a1));
      await expectLater(herd.add(fields('840 003 000 000 001')), throwsA(isA<AlreadyRecorded>()));
      await sync();
      clinic.put(t.id, fields(a1), 2, voided: '2026-12-21T00:00:00Z');
      await sync();
      expect((await herd.find(t.id))!.voided, isTrue);
      await herd.add(fields(a1));
      await sync();
      expect(clinic.records, hasLength(2));
    });
    test('sends a long day in parts', () async {
      clinic.up = false;
      for (var i = 0; i < 230; i++) {
        await herd.add(fields('840003${(100000000 + i)}'));
      }
      clinic.up = true;
      server.calls.clear();
      await sync();
      expect(server.to('POST /v1/sync/push').map((c) => ((c.body as Map)['items'] as List).length), [100, 100, 30]);
      expect((await herd.counts()), (all: 230, waiting: 0, problems: 0));
    });
    test('searches numbers with spaces, words, and special characters', () async {
      await herd.add(fields(a1, {'visualId': '10%', 'breed': 'Red Angus'}));
      await herd.add(fields(a2, {'visualId': '100'}));
      Future<int> n(String s) async => (await herd.list(search: s)).length;
      expect([await n('840 003 000 000 002'), await n('angus red'), await n('10%'), await n('10'), await n("x' OR 1=1")], [1, 1, 1, 2, 0]);
    });
    test('another person on the same phone gets a separate file', () async {
      final names = <String>[];
      final d = ProviderContainer(overrides: [apiProvider.overrideWithValue(Api('http://api.test', MemoryVault({Api.refreshKey: 'r', 'user': '{"id":"u2","name":"B","role":"VET"}'}), client: FakeServer({...clinic.routes, 'POST /v1/auth/refresh': session(person('VET', id: 'u2'))}).client)), openDbProvider.overrideWithValue((n) {
              names.add(n);
              return memory(n);
            })]);
      addTearDown(d.dispose);
      d.listen(sessionProvider, (_, _) {});
      while (d.read(sessionProvider) is! SignedIn) {
        await Future<void>.delayed(const Duration(milliseconds: 1));
      }
      await d.read(herdProvider.future);
      expect(names, ['tags_u2.db']);
    });
  });
}
