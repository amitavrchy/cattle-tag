import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../bits.dart';
import '../data.dart';
import '../kit/format.dart';
import '../kit/ui.dart';

/// Officials' requests and the 48-hour clock. The clock runs on the phone, so it is right even without signal.
class RequestsPage extends ConsumerWidget {
  const RequestsPage({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final all = ref.watch(requestsProvider), open = [...?all.value?.where((r) => r['status'] == 'open')], done = [...?all.value?.where((r) => r['status'] != 'open')];
    return Scaffold(
      appBar: AppBar(title: const Text('Records requests')),
      body: Column(children: [
        const SyncLine(),
        Expanded(child: PageBody(onRefresh: ref.read(syncProvider.notifier).now, children: [
          const Text('When animal health officials ask for tag records, you have 48 hours from the moment the request arrives. Log requests and send the files from the website.'),
          if (open.isEmpty) Text('No open requests', style: context.text.titleMedium),
          for (final r in open) Builder(builder: (context) {
            final due = DateTime.parse(r['dueAt'] as String), left = due.difference(DateTime.now()), late = left.isNegative, h = left.abs().inHours, tone = late || h < 6 ? Tone.bad : h < 24 ? Tone.warn : Tone.info, missing = List<String>.from(r['missingEids'] as List);
            return Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(color: context.look.surface, border: Border(left: BorderSide(color: context.look.tone(tone).$1, width: 6))),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 5, children: [
                Text('${h > 0 ? '$h hours' : '${left.abs().inMinutes} minutes'} ${late ? 'past due' : 'left'}', style: context.text.titleLarge!.copyWith(color: context.look.tone(tone).$1)),
                Text(r['agency'] as String, style: context.text.titleMedium),
                Text('Answer by ${moment(due)}. ${plural(r['matching'] as int, 'record')} found.'),
                if (missing.isNotEmpty) Text('Not in your records: ${missing.length > 5 ? plural(missing.length, 'number') : missing.join(', ')}', style: TextStyle(color: context.look.bad, fontWeight: FontWeight.w600)),
              ]),
            );
          }),
          if (done.isNotEmpty) Text('Answered', style: context.text.titleLarge),
          for (final r in done.take(20)) Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(r['agency'] as String, style: context.text.titleMedium), if (r['respondedAt'] != null) Text('Sent ${moment(DateTime.parse(r['respondedAt'] as String))}')]),
        ])),
      ]),
    );
  }
}
