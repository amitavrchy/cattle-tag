import 'dart:convert';

import 'package:sqflite/sqflite.dart';
import 'package:uuid/uuid.dart';

import 'eid.dart';
import 'kit/api.dart';

const fieldNames = ['eid', 'vetId', 'premisesId', 'appliedAt', 'visualId', 'breed', 'sex', 'ageValue', 'ageUnit', 'dob', 'description', 'reason', 'replacesId', 'replaceNote', 'latitude', 'longitude'];
Json fieldsOf(Json r) => {for (final k in fieldNames) k: r[k]};

/// Where a record on this phone stands with the clinic.
enum Sync { synced, waiting, conflict, duplicate, rejected }

class Tag {
  Tag(Map<String, Object?> r) : id = r['id'] as String, fields = jsonDecode(r['fields'] as String) as Json, server = r['server'] == null ? null : jsonDecode(r['server'] as String) as Json, version = r['version'] as int, rev = r['rev'] as int, sync = Sync.values.byName(r['state'] as String), message = r['message'] as String?;
  final String id;

  /// What this phone shows and will send.
  final Json fields;

  /// The clinic's copy as last seen.
  final Json? server;
  final int version, rev;
  final Sync sync;
  final String? message;
  String get eid => fields['eid'] as String;
  DateTime get appliedAt => DateTime.parse(fields['appliedAt'] as String);
  bool get voided => server?['voidedAt'] != null;
  bool get problem => sync.index >= Sync.conflict.index;
  Eid get check => parseEid(eid, (fields['appliedAt'] as String).substring(0, 10));

  /// Details a trace would need. They never block saving at the chute.
  List<String> get gaps => [if (fields['premisesId'] == null) 'No premises', if (fields['breed'] == null) 'No breed', if (fields['sex'] == null) 'No sex', if (fields['ageValue'] == null && fields['dob'] == null) 'No age', if (fields['replacesId'] != null && fields['replaceNote'] == null) 'No reason for the second tag'];
}

class AlreadyRecorded implements Exception {
  AlreadyRecorded(this.tag);
  final Tag tag;
}

/// The clinic's records on this phone. Every screen reads from here, so the app is the same with and without signal.
class Herd {
  Herd(this.db, this.onChange);
  final Database db;
  final void Function() onChange;
  static const schema = 1;

  static Future<void> create(Database db, int _) async {
    await db.execute('CREATE TABLE tags (id TEXT PRIMARY KEY, eid TEXT NOT NULL, applied TEXT NOT NULL, live INTEGER NOT NULL, words TEXT NOT NULL, fields TEXT NOT NULL, server TEXT, version INTEGER NOT NULL, rev INTEGER NOT NULL, state TEXT NOT NULL, message TEXT)');
    await db.execute('CREATE INDEX tags_eid ON tags (eid)');
    await db.execute('CREATE INDEX tags_applied ON tags (applied DESC)');
    await db.execute('CREATE INDEX tags_state ON tags (state)');
    await db.execute('CREATE TABLE notes (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  }

  Future<Tag?> _one(DatabaseExecutor d, String where, List<Object?> args) async => switch (await d.query('tags', where: where, whereArgs: args, limit: 1)) { [final r] => Tag(r), _ => null };
  Future<Tag?> find(String id) => _one(db, 'id = ?', [id]);

  Map<String, Object?> _row(String id, Json f, {Json? server, required int version, required int rev, required Sync state, String? message}) => {
        'id': id, 'eid': f['eid'], 'applied': DateTime.parse(f['appliedAt'] as String).toUtc().toIso8601String(), 'live': server?['voidedAt'] == null ? 1 : 0, 'fields': jsonEncode(f), 'server': server == null ? null : jsonEncode(server), 'version': version, 'rev': rev, 'state': state.name, 'message': message,
        'words': [f['eid'], f['visualId'], f['breed'], f['replacesId'], f['description'], (server?['premises'] as Map?)?['ownerName'], (server?['premises'] as Map?)?['name'], (server?['premises'] as Map?)?['code']].whereType<String>().join(' ').toLowerCase(),
      };
  Json _clean(Json f) {
    final e = parseEid(f['eid'] as String, (f['appliedAt'] as String).substring(0, 10));
    if (!e.ok) throw ApiError(400, e.message);
    return {...fieldsOf(f), 'eid': e.number};
  }

  /// Saves on this phone first. Sending is a separate step.
  Future<Tag> add(Json f) async {
    final c = _clean(f), id = const Uuid().v4();
    final t = await db.transaction((x) async {
      final old = await _one(x, 'eid = ? AND live = 1', [c['eid']]);
      if (old != null) throw AlreadyRecorded(old);
      await x.insert('tags', _row(id, c, version: 0, rev: 1, state: Sync.waiting));
      return (await _one(x, 'id = ?', [id]))!;
    });
    onChange();
    return t;
  }

  Future<void> edit(String id, Json f) async {
    final c = _clean(f);
    await db.transaction((x) async {
      final t = (await _one(x, 'id = ?', [id]))!, other = await _one(x, 'eid = ? AND live = 1 AND id <> ?', [c['eid'], id]);
      if (other != null) throw AlreadyRecorded(other);
      if (t.voided) throw ApiError(409, 'This record was voided at the clinic');
      if (t.sync == Sync.conflict) throw ApiError(409, 'Choose which version to keep first');
      await x.update('tags', _row(id, c, server: t.server, version: t.version, rev: t.rev + 1, state: Sync.waiting), where: 'id = ?', whereArgs: [id]);
    });
    onChange();
  }

  /// Only for records the clinic has never received. Everything else can be voided, not deleted.
  Future<void> discard(String id) async {
    await db.delete('tags', where: 'id = ? AND version = 0', whereArgs: [id]);
    onChange();
  }

  Future<void> useClinics(String id) async {
    await db.transaction((x) async {
      final t = (await _one(x, 'id = ?', [id]))!, s = t.server;
      if (s == null || s['id'] != id) {
        await x.delete('tags', where: 'id = ? AND version = 0', whereArgs: [id]);
      } else {
        await x.update('tags', _row(id, fieldsOf(s), server: s, version: s['version'] as int, rev: t.rev + 1, state: Sync.synced), where: 'id = ?', whereArgs: [id]);
      }
    });
    onChange();
  }

  Future<void> keepMine(String id) async {
    await db.transaction((x) async {
      final t = (await _one(x, 'id = ?', [id]))!;
      if (t.sync != Sync.conflict || t.voided) return;
      // Sent as a change to the version just looked at. If the clinic edits again meanwhile, it is a conflict again.
      await x.update('tags', _row(id, t.fields, server: t.server, version: t.server!['version'] as int, rev: t.rev + 1, state: Sync.waiting), where: 'id = ?', whereArgs: [id]);
    });
    onChange();
  }

  Future<List<Tag>> waiting(int limit) async => [for (final r in await db.query('tags', where: "state = 'waiting'", orderBy: 'applied', limit: limit)) Tag(r)];

  /// Takes in the answer for one sent record.
  Future<void> answered(Tag sent, String status, Json? record, String? message) async {
    await db.transaction((x) async {
      final now = await _one(x, 'id = ?', [sent.id]);
      if (now == null) return;
      final edited = now.rev != sent.rev;
      Future<void> put(Json f, Json? server, int version, Sync s) => x.update('tags', _row(sent.id, f, server: server, version: version, rev: now.rev, state: s, message: s == Sync.synced || s == Sync.waiting ? null : message), where: 'id = ?', whereArgs: [sent.id]);
      switch (status) {
        case 'created' || 'updated' || 'unchanged' when record != null && !edited:
          await put(fieldsOf(record), record, record['version'] as int, Sync.synced);
        case 'created' || 'updated' || 'unchanged' when record != null:
          // Changed again while the first version was on its way. The newer text stays and goes next. After "unchanged" the clinic
          // may already be further on, so keep the version we know. The next send then shows a conflict instead of overwriting.
          await put(now.fields, record, status == 'unchanged' ? (sent.version == 0 ? 1 : sent.version) : record['version'] as int, Sync.waiting);
        case _ when edited:
          break; // The next send gets its own answer.
        case 'duplicate' || 'conflict':
          await put(now.fields, record, now.version, Sync.values.byName(status));
        case _:
          await put(now.fields, record ?? now.server, now.version, Sync.rejected);
      }
    });
  }

  Future<int> get cursor async => int.parse(await note('cursor') ?? '0');

  /// Takes in changes from the clinic. The cursor moves in the same step, so nothing is skipped if the app is closed halfway.
  Future<void> pulled(List<Json> records, int cursor) async {
    await db.transaction((x) async {
      for (final r in records) {
        final t = await _one(x, 'id = ?', [r['id']]);
        // Unsent work is never overwritten. Sending it decides whether there is a conflict.
        if (t == null || t.sync == Sync.synced) {
          await x.insert('tags', _row(r['id'] as String, fieldsOf(r), server: r, version: r['version'] as int, rev: (t?.rev ?? 0) + 1, state: Sync.synced), conflictAlgorithm: ConflictAlgorithm.replace);
        } else if (t.sync == Sync.conflict) {
          await x.update('tags', _row(t.id, t.fields, server: r, version: t.version, rev: t.rev, state: t.sync, message: t.message), where: 'id = ?', whereArgs: [t.id]);
        }
      }
      await x.insert('notes', {'key': 'cursor', 'value': '$cursor'}, conflictAlgorithm: ConflictAlgorithm.replace);
    });
  }

  Future<List<Tag>> list({String search = '', bool waiting = false, bool problems = false, int limit = 60}) async {
    final words = search.toLowerCase().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).toList(), digits = search.replaceAll(RegExp(r'[\s\-]'), '');
    // "840 003 1" is one number, not three words.
    final terms = RegExp(r'^\d{4,}$').hasMatch(digits) ? [digits] : words;
    final where = [for (final _ in terms) r"words LIKE ? ESCAPE '\'", if (waiting) "state = 'waiting'", if (problems) "state IN ('conflict', 'duplicate', 'rejected')"].join(' AND ');
    final rows = await db.query('tags', where: where.isEmpty ? null : where, whereArgs: [for (final w in terms) '%${w.replaceAllMapped(RegExp(r'[%_\\]'), (m) => '\\${m[0]}')}%'], orderBy: 'applied DESC, id', limit: limit);
    return [for (final r in rows) Tag(r)];
  }

  Future<({int all, int waiting, int problems})> counts() async {
    final r = (await db.rawQuery("SELECT COUNT(*) a, COALESCE(SUM(state = 'waiting'), 0) w, COALESCE(SUM(state IN ('conflict', 'duplicate', 'rejected')), 0) p FROM tags")).single;
    return (all: r['a'] as int, waiting: r['w'] as int, problems: r['p'] as int);
  }

  Future<String?> note(String key) async => switch (await db.query('notes', where: 'key = ?', whereArgs: [key])) { [final r] => r['value'] as String, _ => null };
  Future<void> setNote(String key, Object value) => db.insert('notes', {'key': key, 'value': value is String ? value : jsonEncode(value)}, conflictAlgorithm: ConflictAlgorithm.replace);
}
