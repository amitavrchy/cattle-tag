import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'bits.dart';
import 'data.dart';
import 'kit/api.dart';
import 'kit/ui.dart';

/// Details that stay the same from one animal to the next. Remembered on the phone, so a restart at the chute costs nothing.
class Group {
  Group([Json? j]) : v = {...?j};
  final Json v;
  Json toFields() => {for (final k in ['vetId', 'premisesId', 'breed', 'sex', 'ageValue', 'ageUnit', 'reason']) k: v[k]};
}

final groupProvider = AsyncNotifierProvider<GroupNotifier, Group>(GroupNotifier.new);

class GroupNotifier extends AsyncNotifier<Group> {
  @override
  Future<Group> build() async {
    final user = ref.watch(userProvider), s = await (await ref.watch(herdProvider.future)).note('group'), g = Group(s == null ? null : jsonDecode(s) as Json);
    // A vet's own records always carry that vet. Clinic admins start as themselves and may choose another.
    if (user != null && (user.role == 'VET' || (user.role == 'CLINIC_ADMIN' && g.v['vetId'] == null))) g.v['vetId'] = user.id;
    return g;
  }

  Future<void> set(Json change) async {
    final g = Group({...?state.value?.v, ...change});
    state = AsyncData(g);
    await (await ref.read(herdProvider.future)).setNote('group', g.v);
  }
}

/// Breed, sex, age and the rest. Used for the whole group and for one record.
class CommonFields extends ConsumerWidget {
  const CommonFields(this.v, this.set, {super.key, this.bad = const {}});
  final Json v;
  final void Function(Json) set;
  final Map<String, String> bad;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final vets = ref.watch(vetsProvider).value ?? const [], places = ref.watch(premisesProvider).value ?? const [], user = ref.watch(userProvider), own = user?.role == 'VET';
    List<(String?, String)> open(List<(String, String)> l) => [(null, 'Not set'), ...l];
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 14, children: [
      if (!own) Choice<String>('Veterinarian', v['vetId'] as String?, [for (final x in vets) (x['id'] as String, x['name'] as String), if (vets.isEmpty && user != null && user.role == 'CLINIC_ADMIN') (user.id, user.name)], (x) => set({'vetId': x}), error: bad['vetId']),
      Choice<String?>('Premises', v['premisesId'] as String?, open([for (final x in places) (x['id'] as String, premisesName(x))]), (x) => set({'premisesId': x}), hint: places.isEmpty ? 'Add a premises under More, so each tag can be traced to a place.' : null),
      _Breed(v['breed'] as String?, (x) => set({'breed': x})),
      Choice<String?>('Sex', v['sex'] as String?, open(sexes), (x) => set({'sex': x})),
      Row(crossAxisAlignment: CrossAxisAlignment.start, spacing: 12, children: [
        Expanded(child: _Typed('Age', v['ageValue'] == null ? '' : '${v['ageValue']}', (x) => set({'ageValue': x.isEmpty ? null : int.tryParse(x) ?? 0, 'ageUnit': x.isEmpty ? null : v['ageUnit'] ?? 'M'}), number: true, error: bad['ageValue'])),
        Expanded(child: Choice<String>('Age in', v['ageUnit'] as String? ?? 'M', ages, v['ageValue'] == null ? null : (x) => set({'ageUnit': x}))),
      ]),
      Choice<String?>('Why tagged', v['reason'] as String?, open(reasons), (x) => set({'reason': x})),
    ]);
  }
}

/// A text box that follows its value when it changes from outside, without moving the cursor while typing.
class _Typed extends StatefulWidget {
  const _Typed(this.label, this.value, this.put, {this.number = false, this.error});
  final String label, value;
  final ValueChanged<String> put;
  final bool number;
  final String? error;
  @override
  State<_Typed> createState() => _TypedState();
}

class _TypedState extends State<_Typed> {
  late final c = TextEditingController(text: widget.value);
  @override
  void didUpdateWidget(_Typed old) {
    super.didUpdateWidget(old);
    if (widget.value != old.value && widget.value != c.text) c.text = widget.value;
  }

  @override
  void dispose() {
    c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => TextBox(widget.label, c, number: widget.number, error: widget.error, max: widget.number ? 3 : 40, onChanged: (v) => widget.put(v.trim()));
}

class _Breed extends StatelessWidget {
  const _Breed(this.value, this.put);
  final String? value;
  final ValueChanged<String?> put;
  @override
  Widget build(BuildContext context) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(child: _Typed('Breed', value ?? '', (v) => put(v.isEmpty ? null : v))),
        PopupMenuButton<String>(tooltip: 'Common breeds', icon: const Icon(Icons.arrow_drop_down), padding: const EdgeInsets.all(14), onSelected: put, itemBuilder: (_) => [for (final b in breeds) PopupMenuItem(value: b, child: Text(b))]),
      ]);
}
