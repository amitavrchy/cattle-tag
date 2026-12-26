import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../bits.dart';
import '../data.dart';
import '../eid.dart';
import '../fields.dart';
import '../herd.dart';
import '../kit/api.dart';
import '../kit/format.dart';
import '../kit/session.dart';
import '../kit/ui.dart';

class RecordPage extends ConsumerStatefulWidget {
  const RecordPage(this.id, {super.key});
  final String id;
  @override
  ConsumerState<RecordPage> createState() => _RecordPageState();
}

class _RecordPageState extends ConsumerState<RecordPage> {
  bool editing = false;
  Object? error;
  Future<Herd> get herd => ref.read(herdProvider.future);

  String show(String k, Object? v) {
    if (v == null) return 'Not set';
    String name(List<(String, String)> l) => l.where((x) => x.$1 == v).firstOrNull?.$2 ?? '$v';
    return switch (k) {
      'eid' => spaced('$v'), 'appliedAt' => moment(DateTime.parse('$v')), 'dob' => day('$v'), 'sex' => name(sexes), 'ageUnit' => name(ages), 'reason' => name(reasons),
      'vetId' => (ref.read(vetsProvider).value ?? const []).where((x) => x['id'] == v).firstOrNull?['name'] as String? ?? 'Another veterinarian',
      'premisesId' => switch ((ref.read(premisesProvider).value ?? const []).where((x) => x['id'] == v).firstOrNull) { final p? => premisesName(p), _ => 'Another premises' },
      _ => '$v',
    };
  }

  Future<void> voidIt(Tag t) async {
    final why = TextEditingController();
    Object? bad;
    await sheet<void>(context, 'Void this record?', (c) => StatefulBuilder(builder: (c, set) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 14, children: [
          const Text('The record stays in the clinic\'s files for five years, marked as void. This needs a connection and cannot be undone.'),
          TextBox('Reason', why, max: 200),
          Problem(bad),
          WorkButton('Void the record', onError: (e) => set(() => bad = e), onPressed: () async {
            if (why.text.trim().length < 3) throw ApiError(400, 'Write a short reason');
            await ref.read(apiProvider).post('/v1/tags/${t.id}/void', {'reason': why.text.trim()});
            await ref.read(syncProvider.notifier).now();
            if (c.mounted) Navigator.pop(c);
          }),
        ])));
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(userProvider);
    return Scaffold(
      appBar: AppBar(title: Text(editing ? 'Edit record' : 'Record')),
      body: Loaded(ref.watch(tagProvider(widget.id)), retry: () => ref.invalidate(tagProvider(widget.id)), builder: (t) {
        if (t == null) return const PageBody(children: [Text('This record is no longer on this phone.')]);
        if (editing) return _Edit(t, done: () => setState(() => editing = false));
        final (tone, label) = syncLabel(t);
        final mayEdit = !t.voided && t.sync != Sync.conflict && (user?.role != 'VET' || t.fields['vetId'] == user?.id);
        void act(Future<void> Function() f) => f().catchError((Object e) => mounted ? setState(() => error = e) : null);
        return PageBody(children: [
          Align(alignment: Alignment.centerLeft, child: EidPlate(t.eid, official: t.check.official, big: true)),
          StatusText(label, tone),
          if (!t.check.official) Text(t.check.message),
          if (t.voided) Notice('${t.server!['voidReason'] ?? ''}', title: 'Voided at the clinic', tone: Tone.neutral),
          Problem(error),
          if (t.sync == Sync.conflict)
            Box(edge: context.look.warn, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 12, children: [
              Text(t.voided ? 'Your change could not be saved because the clinic voided this record.' : 'You and the clinic both changed this record. Choose which one to keep.'),
              if (!t.voided) for (final k in fieldNames.where((k) => k != 'latitude' && k != 'longitude' && '${t.fields[k]}' != '${t.server![k]}')) Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(labels[k]!, style: const TextStyle(fontWeight: FontWeight.w700)), Text('This phone: ${show(k, t.fields[k])}'), Text('Clinic: ${show(k, t.server![k])}')]),
              if (!t.voided) FilledButton(onPressed: () => act(() async {
                await (await herd).keepMine(t.id);
                ref.read(syncProvider.notifier).soon();
              }), child: const Text('Keep this phone\'s version')),
              OutlinedButton(onPressed: () => act(() async => (await herd).useClinics(t.id)), child: const Text('Use the clinic\'s version')),
            ])),
          if (t.sync == Sync.duplicate)
            Notice(t.version == 0 ? 'The clinic already has this number, tagged ${t.server == null ? 'before' : moment(DateTime.parse(t.server!['appliedAt'] as String))}. Check the tag. If you misread it, fix the number. If it is the same animal, drop this copy.' : t.message ?? '', title: 'This number is already recorded', tone: Tone.warn, action: Wrap(spacing: 10, runSpacing: 10, children: [
              FilledButton(onPressed: () => setState(() => editing = true), child: const Text('Fix the number')),
              OutlinedButton(onPressed: () => act(() async {
                await (await herd).useClinics(t.id);
                if (t.version == 0 && context.mounted) context.pop();
              }), child: Text(t.version == 0 ? 'Drop this copy' : 'Undo my change')),
            ])),
          if (t.sync == Sync.rejected)
            Notice(t.message ?? 'The clinic did not accept this record.', title: 'Not accepted', tone: Tone.bad, action: Wrap(spacing: 10, runSpacing: 10, children: [
              if (mayEdit) FilledButton(onPressed: () => setState(() => editing = true), child: const Text('Fix it')),
              if (t.version > 0) OutlinedButton(onPressed: () => act(() async => (await herd).useClinics(t.id)), child: const Text('Undo my change')),
            ])),
          if (t.gaps.isNotEmpty && !t.voided) Notice('${t.gaps.join('. ')}. A trace is quicker with these filled in.', tone: Tone.info),
          Box(child: Column(spacing: 9, children: [for (final k in fieldNames.where((k) => !const ['eid', 'ageUnit', 'latitude', 'longitude'].contains(k) && (t.fields[k] != null || const ['premisesId', 'visualId'].contains(k)))) Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Expanded(flex: 2, child: Text(labels[k]!, style: TextStyle(color: context.look.muted))), Expanded(flex: 3, child: Text('${show(k, t.fields[k])}${k == 'ageValue' ? ' ${show('ageUnit', t.fields['ageUnit'])}' : ''}', style: const TextStyle(fontWeight: FontWeight.w600)))])])),
          if (mayEdit && !t.problem) OutlinedButton(onPressed: () => setState(() => editing = true), child: const Text('Edit')),
          if (t.version == 0) TextButton(style: TextButton.styleFrom(foregroundColor: context.look.bad), onPressed: () => act(() async {
            if (!await confirm(context, 'Delete this record?', 'It was never sent to the clinic. Deleting it leaves no copy.', 'Delete')) return;
            await (await herd).discard(t.id);
            if (context.mounted) context.pop();
          }), child: const Text('Delete from this phone')),
          if (t.version > 0 && t.sync == Sync.synced && !t.voided && user?.role != 'STAFF') TextButton(style: TextButton.styleFrom(foregroundColor: context.look.bad), onPressed: () => voidIt(t), child: const Text('Void this record')),
        ]);
      }),
    );
  }
}

class _Edit extends ConsumerStatefulWidget {
  const _Edit(this.t, {required this.done});
  final Tag t;
  final VoidCallback done;
  @override
  ConsumerState<_Edit> createState() => _EditState();
}

class _EditState extends ConsumerState<_Edit> {
  late Json f = {...widget.t.fields};
  late final text = {for (final k in ['eid', 'visualId', 'description', 'replacesId', 'replaceNote']) k: TextEditingController(text: f[k] as String? ?? '')};
  Map<String, String> bad = {};
  Object? error;
  @override
  void dispose() {
    for (final c in text.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    for (final e in text.entries) {
      final v = e.value.text.trim();
      f[e.key] = v.isEmpty ? null : v;
    }
    final n = parseEid(f['eid'] as String? ?? ''), age = f['ageValue'] as int?;
    setState(() => bad = {if (!n.ok) 'eid': n.message, if (f['vetId'] == null) 'vetId': 'Choose the veterinarian', if (age != null && (age < 1 || age > 600)) 'ageValue': 'Whole number, 1 to 600', if (f['replacesId'] != null && f['replaceNote'] == null) 'replaceNote': 'Say why the animal got a second tag'});
    if (bad.isNotEmpty) return;
    try {
      await (await ref.read(herdProvider.future)).edit(widget.t.id, f);
    } on AlreadyRecorded catch (e) {
      throw ApiError(409, 'Tag ${spaced(e.tag.eid)} is already recorded');
    }
    ref.read(syncProvider.notifier).soon();
    widget.done();
  }

  @override
  Widget build(BuildContext context) => PageBody(children: [
        TextBox('15-digit number', text['eid']!, error: bad['eid'], max: 40),
        TextBox('Visual tag', text['visualId']!, max: 30),
        CommonFields(f, (x) => setState(() => f = {...f, ...x}), bad: bad),
        DateBox('Birth date', f['dob'] as String?, (v) => setState(() => f['dob'] = v), show: day, last: today(), clearable: true),
        TextBox('Description', text['description']!, max: 200),
        TextBox('Old tag number, if it replaces one', text['replacesId']!, max: 20),
        TextBox('Why a second tag?', text['replaceNote']!, max: 200, error: bad['replaceNote']),
        Problem(error),
        WorkButton('Save changes', onPressed: save, onError: (e) => setState(() => error = e)),
        TextButton(onPressed: widget.done, child: const Text('Cancel')),
      ]);
}
