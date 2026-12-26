import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../bits.dart';
import '../data.dart';
import '../kit/format.dart';
import '../kit/ui.dart';

class RecordsPage extends ConsumerStatefulWidget {
  const RecordsPage({super.key});
  @override
  ConsumerState<RecordsPage> createState() => _RecordsPageState();
}

class _RecordsPageState extends ConsumerState<RecordsPage> {
  final search = TextEditingController();
  String only = '';
  int limit = 60;
  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final q = (search: search.text.trim(), only: only, limit: limit), n = ref.watch(countsProvider).value;
    Widget chip(String k, String label) => ChoiceChip(label: Text(label), selected: only == k, showCheckmark: false, selectedColor: context.look.action, onSelected: (_) => setState(() => only = only == k ? '' : k));
    return Scaffold(
      appBar: AppBar(title: const Text('Records')),
      body: Column(children: [
        const SyncLine(),
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 14, 18, 4),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 8, children: [
            TextBox('Search number, visual tag, owner or premises', search, onChanged: (_) => setState(() => limit = 60)),
            if (n != null && n.waiting + n.problems > 0) Wrap(spacing: 8, children: [if (n.problems > 0) chip('problems', '${n.problems} need a decision'), if (n.waiting > 0) chip('waiting', '${n.waiting} not sent')]),
          ]),
        ),
        Expanded(
          child: Loaded(ref.watch(listProvider(q)), retry: () => ref.invalidate(listProvider(q)), builder: (rows) => PageBody(gap: 10, onRefresh: ref.read(syncProvider.notifier).now, children: [
                if (rows.isEmpty) Text(q.search.isEmpty && only.isEmpty ? 'No records yet. Tag an animal, or pull down to fetch the clinic\'s records.' : 'No record matches.'),
                for (final t in rows) TagTile(t, onTap: () => context.push('/record/${t.id}')),
                if (rows.length == limit) OutlinedButton(onPressed: () => setState(() => limit += 60), child: const Text('Show more')) else if (rows.isNotEmpty) Text('${plural(rows.length, 'record')} on this phone', style: context.text.bodySmall),
              ])),
        ),
      ]),
    );
  }
}
