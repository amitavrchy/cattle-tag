import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'app.dart';
import 'data.dart';
import 'eid.dart';
import 'herd.dart';
import 'kit/format.dart';
import 'kit/ui.dart';

/// The number the way it looks on the animal. A number that is not official has no yellow.
class EidPlate extends StatelessWidget {
  const EidPlate(this.eid, {super.key, this.official = true, this.big = false});
  final String eid;
  final bool official, big;
  @override
  Widget build(BuildContext context) => Container(
        padding: EdgeInsets.symmetric(horizontal: big ? 14 : 9, vertical: big ? 8 : 4),
        decoration: BoxDecoration(color: official ? tagYellow : context.look.surface, border: Border.all(color: official ? const Color(0xFFB89800) : context.look.lineStrong), borderRadius: BorderRadius.circular(5)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Container(width: big ? 9 : 6, height: big ? 9 : 6, decoration: BoxDecoration(color: context.look.ink, shape: BoxShape.circle)),
          SizedBox(width: big ? 11 : 7),
          Flexible(child: FittedBox(fit: BoxFit.scaleDown, child: Text(spaced(eid), semanticsLabel: eid.split('').join(' '), style: TextStyle(fontWeight: FontWeight.w700, fontSize: big ? 24 : 17, height: 1.2, fontFeatures: const [FontFeature.tabularFigures()])))),
        ]),
      );
}

(Tone, String) syncLabel(Tag t) => switch (t.sync) { Sync.synced => t.voided ? (Tone.neutral, 'Voided') : (Tone.good, 'At the clinic'), Sync.waiting => (Tone.neutral, 'On this phone'), Sync.conflict => (Tone.warn, 'Changed in two places'), Sync.duplicate => (Tone.warn, 'Already recorded'), Sync.rejected => (Tone.bad, 'Not accepted') };

/// One line that always tells the truth about where the records are.
/// Today's checks need only the time, which keeps the line short.
String _since(DateTime at) => isoDay(at.toLocal()) == isoDay(DateTime.now()) ? 'at ${moment(at).split(', ').last}' : moment(at);

class SyncLine extends ConsumerWidget {
  const SyncLine({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(syncProvider), n = ref.watch(countsProvider).value, w = n?.waiting ?? 0;
    final (Tone tone, String text) = s.busy ? (Tone.neutral, 'Sending and checking for changes') : w > 0 ? (Tone.warn, '${plural(w, 'record')} on this phone only${s.offline ? '. No signal' : ''}') : s.error != null ? (Tone.warn, s.offline ? 'No signal. Everything you tag is saved on this phone' : messageOf(s.error!)) : s.at == null ? (Tone.neutral, 'Not checked with the clinic yet') : (Tone.good, 'All sent. Checked ${_since(s.at!)}');
    return Material(
      color: context.look.tone(tone).$2,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(18, 2, 6, 2),
        child: Row(children: [Expanded(child: Semantics(liveRegion: true, child: StatusText(text, tone))), IconButton(tooltip: 'Send and check now', onPressed: s.busy ? null : () => ref.read(syncProvider.notifier).now(), icon: s.busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.5)) : const Icon(Icons.sync))]),
      ),
    );
  }
}

class TagTile extends StatelessWidget {
  const TagTile(this.t, {super.key, required this.onTap});
  final Tag t;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final (tone, label) = syncLabel(t);
    final f = t.fields;
    final about = [if (f['visualId'] != null) 'Tag ${f['visualId']}', ?f['breed'], if (f['sex'] != null) sexes.firstWhere((s) => s.$1 == f['sex'], orElse: () => ('', '')).$2.toLowerCase()].join(', ');
    return Material(
      color: context.look.surface,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6), side: BorderSide(color: t.problem ? context.look.tone(tone).$1 : context.look.line, width: t.problem ? 2 : 1)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(onTap: onTap, child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 7, children: [
        EidPlate(t.eid, official: t.check.official),
        if (about.isNotEmpty) Text(about),
        Wrap(spacing: 16, runSpacing: 4, children: [StatusText(label, tone), Text(moment(t.appliedAt), style: context.text.bodySmall)]),
      ]))),
    );
  }
}

const sexes = [('M', 'Male'), ('F', 'Female'), ('N', 'Neutered male'), ('S', 'Spayed female'), ('X', 'Not known')];
const ages = [('M', 'months'), ('Y', 'years'), ('W', 'weeks'), ('D', 'days')];
const reasons = [('interstate', 'Interstate movement'), ('sale', 'Sale'), ('show', 'Show or exhibition'), ('replacement', 'Replacing a lost tag'), ('import', 'Import'), ('herd_record', 'Herd record'), ('other', 'Other')];
const breeds = ['Angus', 'Red Angus', 'Hereford', 'Charolais', 'Simmental', 'Gelbvieh', 'Limousin', 'Shorthorn', 'Brahman', 'Holstein', 'Jersey', 'Crossbred'];
const labels = {'eid': 'Number', 'vetId': 'Veterinarian', 'premisesId': 'Premises', 'appliedAt': 'Tagged', 'visualId': 'Visual tag', 'breed': 'Breed', 'sex': 'Sex', 'ageValue': 'Age', 'ageUnit': 'Age unit', 'dob': 'Birth date', 'description': 'Description', 'reason': 'Why tagged', 'replacesId': 'Replaces', 'replaceNote': 'Reason for second tag', 'latitude': 'Latitude', 'longitude': 'Longitude'};
