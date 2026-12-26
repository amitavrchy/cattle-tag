import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../bits.dart';
import '../data.dart';
import '../kit/api.dart';
import '../kit/format.dart';
import '../kit/session.dart';
import '../kit/ui.dart';

class MorePage extends ConsumerWidget {
  const MorePage({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(userProvider), n = ref.watch(countsProvider).value, places = ref.watch(premisesProvider).value ?? const [];
    Future<void> addPremises() async {
      final c = {for (final k in ['code', 'name', 'ownerName', 'address']) k: TextEditingController()};
      Object? bad;
      await sheet<void>(context, 'Add a premises', (x) => StatefulBuilder(builder: (x, set) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 14, children: [
            TextBox('Premises ID', c['code']!, hint: '6 to 8 letters and digits, from your state', max: 8, caps: TextCapitalization.characters),
            TextBox('Place, such as North pasture', c['name']!, max: 120, caps: TextCapitalization.sentences),
            TextBox('Owner', c['ownerName']!, max: 120, caps: TextCapitalization.words),
            TextBox('Address (optional)', c['address']!, max: 200, caps: TextCapitalization.words),
            Problem(bad),
            WorkButton('Add it', onError: (e) => set(() => bad = e), onPressed: () async {
              final v = {for (final e in c.entries) e.key: e.value.text.trim()};
              if (!RegExp(r'^[A-Za-z0-9]{6,8}$').hasMatch(v['code']!)) throw ApiError(400, 'Premises IDs have 6 to 8 letters and digits');
              if (v['name']!.isEmpty || v['ownerName']!.isEmpty) throw ApiError(400, 'Enter the place and the owner');
              await ref.read(apiProvider).post('/v1/premises', v..removeWhere((_, s) => s.isEmpty));
              await ref.read(syncProvider.notifier).now();
              if (x.mounted) Navigator.pop(x);
            }),
          ])));
    }

    Future<void> leave() async {
      final w = (n?.waiting ?? 0) + (n?.problems ?? 0);
      if (w > 0 && !await confirm(context, 'Sign out with unsent work?', '${plural(w, 'record')} on this phone ${w == 1 ? 'has' : 'have'} not reached the clinic. ${w == 1 ? 'It stays' : 'They stay'} here and can only be sent after you sign in again on this phone.', 'Sign out')) return;
      await ref.read(sessionProvider.notifier).signOut();
    }

    return Scaffold(
      appBar: AppBar(title: const Text('More')),
      body: Column(children: [
        const SyncLine(),
        Expanded(child: PageBody(children: [
          Text(user?.name ?? '', style: context.text.titleLarge),
          Text([?user?.orgName, ?user?.email].join('\n')),
          if (n != null) Box(child: Text('${plural(n.all, 'record')} on this phone. ${n.waiting} waiting to be sent, ${n.problems} waiting for a decision.')),
          Text('Premises', style: context.text.titleLarge),
          if (places.isEmpty) const Text('None yet.'),
          for (final p in places) Text(premisesName(p)),
          OutlinedButton(onPressed: addPremises, child: const Text('Add a premises')),
          const Divider(),
          OutlinedButton(onPressed: () => context.push('/password'), child: const Text('Change password')),
          WorkButton('Sign out', primary: false, onPressed: leave),
          TextButton(onPressed: () => showLicensePage(context: context), child: const Text('Open-source licences')),
        ])),
      ]),
    );
  }
}
