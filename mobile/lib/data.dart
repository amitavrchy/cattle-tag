import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

import 'herd.dart';
import 'kit/api.dart';
import 'kit/session.dart';

/// Opens the database file with this name. Tests use one in memory.
final openDbProvider = Provider<Future<Database> Function(String name)>((_) => (name) async => openDatabase(p.join(await getDatabasesPath(), name), version: Herd.schema, onCreate: Herd.create));
final userProvider = Provider<User?>((ref) => switch (ref.watch(sessionProvider)) { SignedIn(:final user) => user, _ => null });

/// Goes up after every change to the records, so open lists read again.
final changedProvider = NotifierProvider<Changed, int>(Changed.new);

class Changed extends Notifier<int> {
  @override
  int build() => 0;
  void bump() {
    if (ref.mounted) state++;
  }
}

/// One file per person. Someone else signing in on this phone never sees or sends these records.
final herdProvider = FutureProvider<Herd>((ref) async {
  final id = ref.watch(userProvider.select((u) => u?.id));
  if (id == null) throw ApiError(401, 'Sign in to continue');
  final bump = ref.read(changedProvider.notifier).bump, db = await ref.watch(openDbProvider)('tags_$id.db');
  ref.onDispose(db.close);
  return Herd(db, bump);
});
final countsProvider = FutureProvider((ref) async {
  ref.watch(changedProvider);
  return (await ref.watch(herdProvider.future)).counts();
});
final listProvider = FutureProvider.autoDispose.family<List<Tag>, ({String search, String only, int limit})>((ref, q) async {
  ref.watch(changedProvider);
  return (await ref.watch(herdProvider.future)).list(search: q.search, waiting: q.only == 'waiting', problems: q.only == 'problems', limit: q.limit);
});
final tagProvider = FutureProvider.autoDispose.family<Tag?, String>((ref, id) async {
  ref.watch(changedProvider);
  return (await ref.watch(herdProvider.future)).find(id);
});

/// Vets, premises and open requests, as last fetched.
FutureProvider<List<Json>> _cached(String key) => FutureProvider<List<Json>>((ref) async {
      ref.watch(changedProvider);
      final s = await (await ref.watch(herdProvider.future)).note(key);
      return s == null ? const [] : List<Json>.from(jsonDecode(s) as List);
    });
final vetsProvider = _cached('vets'), premisesProvider = _cached('premises'), requestsProvider = _cached('requests');
String premisesName(Json x) => '${x['ownerName']}, ${x['name']} (${x['code']})';

class SyncState {
  const SyncState({this.busy = false, this.at, this.error});
  final bool busy;
  final DateTime? at;
  final Object? error;
  bool get offline => error is ApiError && (error! as ApiError).offline;
}

final syncProvider = NotifierProvider<SyncNotifier, SyncState>(SyncNotifier.new);

/// Sends first, then fetches. Runs on opening, after saving, and every minute while something is waiting.
class SyncNotifier extends Notifier<SyncState> {
  Future<void>? _run;
  Timer? _soon, _minute;
  @override
  SyncState build() {
    final id = ref.watch(userProvider.select((u) => u?.id));
    ref.onDispose(() {
      _soon?.cancel();
      _minute?.cancel();
    });
    if (id == null) return const SyncState();
    _minute = Timer.periodic(const Duration(minutes: 1), (_) async {
      if (((await ref.read(countsProvider.future)).waiting > 0 || state.error != null) && ref.mounted) now().ignore();
    });
    Future.microtask(() async {
      final at = await (await ref.read(herdProvider.future)).note('synced');
      if (!ref.mounted) return;
      if (at != null) state = SyncState(at: DateTime.parse(at));
      await now();
    }).ignore();
    return const SyncState();
  }

  void soon() {
    _soon?.cancel();
    _soon = Timer(const Duration(seconds: 2), () => now().ignore());
  }

  Future<void> now() => _run ??= _sync().whenComplete(() => _run = null);
  Future<void> _sync() async {
    final herd = await ref.read(herdProvider.future), api = ref.read(apiProvider), bump = ref.read(changedProvider.notifier).bump;
    if (!ref.mounted) return;
    state = SyncState(busy: true, at: state.at);
    try {
      for (var batch = await herd.waiting(100); batch.isNotEmpty; batch = await herd.waiting(100)) {
        final r = await api.post('/v1/sync/push', {'items': [for (final t in batch) {'id': t.id, 'baseVersion': t.version, 'fields': t.fields}]}, const Duration(seconds: 60)) as Json, sent = {for (final t in batch) t.id: t};
        final results = List<Json>.from(r['results'] as List);
        for (final x in results) {
          await herd.answered(sent[x['id']]!, x['status'] as String, x['record'] as Json?, x['message'] as String?);
        }
        bump();
        if (results.length < batch.length) throw ApiError(500, 'The clinic did not answer for every record. They stay on this phone.');
      }
      for (var more = true; more;) {
        final r = await api.get('/v1/sync/pull?since=${await herd.cursor}') as Json;
        await herd.pulled(List<Json>.from(r['records'] as List), r['cursor'] as int);
        more = r['more'] == true;
      }
      for (final k in ['vets', 'premises', 'requests']) {
        await herd.setNote(k, await api.get('/v1/$k') as List);
      }
      final at = DateTime.now().toUtc();
      await herd.setNote('synced', at.toIso8601String());
      if (ref.mounted) state = SyncState(at: at);
    } catch (e) {
      if (ref.mounted) state = SyncState(at: state.at, error: e);
    } finally {
      bump();
    }
  }
}
