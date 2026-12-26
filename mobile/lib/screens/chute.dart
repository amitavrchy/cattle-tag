import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../app.dart';
import '../bits.dart';
import '../data.dart';
import '../eid.dart';
import '../fields.dart';
import '../herd.dart';
import '../kit/format.dart';
import '../kit/ui.dart';
import 'camera.dart';

/// Eyes are on the animal, so a save and a failure must feel and sound different.
void signal(bool ok) {
  if (ok) {
    HapticFeedback.lightImpact();
    SystemSound.play(SystemSoundType.click);
  } else {
    HapticFeedback.vibrate();
    SystemSound.play(SystemSoundType.alert);
  }
}

class Entry {
  Entry(this.eid, {this.id, this.problem, this.old});
  final String eid;
  final String? id, problem;

  /// The record that already has this number.
  final Tag? old;
}

class ChutePage extends ConsumerStatefulWidget {
  const ChutePage({super.key});
  @override
  ConsumerState<ChutePage> createState() => _ChutePageState();
}

class _ChutePageState extends ConsumerState<ChutePage> {
  final scan = TextEditingController(), visual = TextEditingController(), old = TextEditingController(), why = TextEditingController(), focus = FocusNode();
  final log = <Entry>[];
  Future<void> queue = Future.value();
  Timer? quiet;
  bool reader = false, replacing = false;
  String? bad, badWhy;
  @override
  void initState() {
    super.initState();
    focus.addListener(keepFocus);
  }

  /// A reader types into whatever has focus. If nothing has it, scans would vanish without a sound, so the box takes it back.
  /// Another text box or an open window keeps it.
  void keepFocus() {
    if (!reader || focus.hasFocus) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && reader && ModalRoute.of(context)?.isCurrent == true && FocusManager.instance.primaryFocus is FocusScopeNode) focus.requestFocus();
    });
    WidgetsBinding.instance.scheduleFrame();
  }

  @override
  void dispose() {
    quiet?.cancel();
    for (final c in [scan, visual, old, why]) {
      c.dispose();
    }
    focus.dispose();
    super.dispose();
  }

  /// Saves run one after another in the order scanned. The box is empty again before the save starts.
  Future<Entry> save(String raw, {Map<String, Object?> extra = const {}}) {
    // The moment of the scan, not of the save.
    final at = DateTime.now().toUtc().toIso8601String(), done = Completer<Entry>();
    queue = queue.then((_) async {
      Entry e;
      try {
        final t = await (await ref.read(herdProvider.future)).add({...(await ref.read(groupProvider.future)).toFields(), ...extra, 'eid': raw, 'appliedAt': at});
        e = Entry(t.eid, id: t.id, problem: t.check.official ? null : t.check.message);
        signal(true);
        ref.read(syncProvider.notifier).soon();
      } on AlreadyRecorded catch (x) {
        e = Entry(x.tag.eid, old: x.tag, problem: 'Already recorded on ${day(isoDay(x.tag.appliedAt.toLocal()))}');
        signal(false);
      } catch (x) {
        e = Entry(raw, problem: messageOf(x));
        signal(false);
      }
      if (mounted) setState(() => log.insert(0, e));
      done.complete(e);
    });
    return done.future;
  }

  void submit() {
    quiet?.cancel();
    final raw = scan.text.trim(), check = parseEid(raw), o = old.text.trim(), group = ref.read(groupProvider).value;
    setState(() {
      bad = raw.isEmpty ? 'Scan or type a number' : check.ok ? null : check.message;
      badWhy = replacing && o.isNotEmpty && why.text.trim().isEmpty ? 'Say why the animal got a second tag' : null;
    });
    if (group?.v['vetId'] == null) {
      signal(false);
      toast(context, 'Choose the veterinarian first');
      editGroup();
      return;
    }
    focus.requestFocus();
    if (bad != null || badWhy != null) {
      signal(false);
      scan.selection = TextSelection(baseOffset: 0, extentOffset: scan.text.length);
      return;
    }
    save(raw, extra: {'visualId': visual.text.trim().isEmpty ? null : visual.text.trim(), if (replacing && o.isNotEmpty) ...{'replacesId': o, 'replaceNote': why.text.trim()}});
    for (final c in [scan, visual, old, why]) {
      c.clear();
    }
    setState(() => replacing = false);
  }

  /// Some readers send the digits without Enter. With the reader on, a full number followed by a pause is a scan.
  void typed(String v) {
    if (bad != null) setState(() => bad = null);
    quiet?.cancel();
    if (v.contains('\n')) return submit();
    if (reader && parseEid(v).ok) quiet = Timer(const Duration(milliseconds: 250), submit);
  }

  Future<void> editGroup() => sheet<void>(context, 'Same for the whole group', (c) => Consumer(builder: (c, ref, _) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 16, children: [CommonFields(ref.watch(groupProvider).value?.v ?? const {}, (x) => ref.read(groupProvider.notifier).set(x)), FilledButton(onPressed: () => Navigator.pop(c), child: const Text('Done'))])));

  Future<void> addList() async {
    final box = TextEditingController();
    final text = await sheet<String>(context, 'Add numbers saved on a reader', (c) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 14, children: [const Text('Paste the list from the reader\'s app. The group details are used for every animal, and the time is now.'), TextBox('Tag numbers', box, lines: 5), FilledButton(onPressed: () => Navigator.pop(c, box.text), child: const Text('Add them'))]));
    if (text == null || !mounted) return;
    final r = parseMany(text), before = log.length;
    for (final e in r.found) {
      await save(e);
    }
    if (!mounted) return;
    final saved = log.take(log.length - before).where((e) => e.id != null).length;
    toast(context, '${plural(saved, 'animal')} saved${r.found.length > saved ? ', ${r.found.length - saved} not saved' : ''}${r.unread > 0 ? '. ${plural(r.unread, 'line')} had no valid number' : ''}');
  }

  @override
  Widget build(BuildContext context) {
    final g = ref.watch(groupProvider).value?.v ?? const {}, places = ref.watch(premisesProvider).value ?? const [], saved = log.where((e) => e.id != null).length;
    final about = [for (final p in places) if (p['id'] == g['premisesId']) p['ownerName'], ?g['breed'], if (g['sex'] != null) sexes.firstWhere((s) => s.$1 == g['sex']).$2.toLowerCase(), if (g['ageValue'] != null) '${g['ageValue']} ${ages.firstWhere((a) => a.$1 == (g['ageUnit'] ?? 'M')).$2}'].join(', ');
    return Scaffold(
      appBar: AppBar(title: const Text('Tag cattle'), actions: [
        IconButton(tooltip: 'Scan a printed barcode', icon: const Icon(Icons.qr_code_scanner), onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => CameraPage(onNumber: save)))),
        PopupMenuButton<int>(onSelected: (_) => addList(), itemBuilder: (_) => const [PopupMenuItem(value: 1, child: Text('Add a list from a reader'))]),
      ]),
      body: Column(children: [
        const SyncLine(),
        Expanded(
          child: PageBody(gap: 14, children: [
            Container(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
              decoration: BoxDecoration(color: tagYellow, borderRadius: BorderRadius.circular(8)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 12, children: [
                TextField(
                  controller: scan, focusNode: focus, autofocus: true, onChanged: typed, onSubmitted: (_) => submit(), onEditingComplete: () {}, autocorrect: false, enableSuggestions: false,
                  // With a reader the on-screen keyboard would only cover the list.
                  keyboardType: reader ? TextInputType.none : TextInputType.number, textInputAction: TextInputAction.done,
                  style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, letterSpacing: 1),
                  decoration: InputDecoration(labelText: '15-digit number', errorText: bad, errorStyle: TextStyle(color: context.look.bad, fontWeight: FontWeight.w700)),
                ),
                // Next to the box, because the keyboard covers whatever is further down.
                if (log.isNotEmpty) Semantics(liveRegion: true, child: Container(
                  padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
                  decoration: BoxDecoration(color: log.first.id == null ? context.look.bad : Colors.white, borderRadius: BorderRadius.circular(6)),
                  child: DefaultTextStyle.merge(
                    style: TextStyle(color: log.first.id == null ? Colors.white : context.look.ink),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, spacing: 10, children: [
                      Icon(log.first.id == null ? Icons.close : Icons.check, color: log.first.id == null ? Colors.white : context.look.good),
                      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 2, children: [
                        Text(log.first.id == null ? 'Not saved: ${log.first.problem}' : 'Saved ${spaced(log.first.eid)}', style: const TextStyle(fontWeight: FontWeight.w700)),
                        Text('This session: ${plural(saved, 'animal')} saved${log.length > saved ? ', ${log.length - saved} not saved' : ''}'),
                      ])),
                    ]),
                  ),
                )),
                Row(children: [const Expanded(child: Text('I use a Bluetooth reader', style: TextStyle(fontWeight: FontWeight.w600))), Switch(value: reader, activeTrackColor: context.look.ink, activeThumbColor: Colors.white, onChanged: (v) {
                  setState(() => reader = v);
                  // The keyboard type only changes when the box gets focus again.
                  focus.unfocus();
                  WidgetsBinding.instance.addPostFrameCallback((_) => focus.requestFocus());
                })]),
                if (reader) const Text('Pair it in your phone\'s Bluetooth settings as a keyboard. Each scan is saved by itself.'),
              ]),
            ),
            Box(pad: const EdgeInsets.fromLTRB(14, 8, 6, 8), child: Row(children: [Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [const Text('Whole group', style: TextStyle(fontWeight: FontWeight.w700)), Text(about.isEmpty ? 'No details set' : about)])), TextButton(onPressed: editGroup, child: const Text('Change'))])),
            TextBox('Visual tag on this animal (optional)', visual, max: 30),
            if (!replacing) Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () => setState(() => replacing = true), child: const Text('This tag replaces an old one'))) else ...[TextBox('Old tag number', old, max: 20), TextBox('Why a second tag?', why, max: 200, error: badWhy, hint: 'Federal rules ask for the reason and both numbers.')],
            FilledButton(onPressed: submit, child: const Text('Save this animal')),
            if (log.isEmpty) const Text('Animals show up here as you scan them.'),
            for (final e in log.take(100))
              InkWell(
                onTap: e.id == null && e.old == null ? null : () => context.push('/record/${e.id ?? e.old!.id}'),
                child: Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 5, children: [EidPlate(e.eid, official: e.id != null && e.problem == null), StatusText(e.problem ?? 'Saved', e.id == null ? Tone.bad : e.problem == null ? Tone.good : Tone.warn)])),
              ),
          ]),
        ),
      ]),
    );
  }
}
