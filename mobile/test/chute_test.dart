import 'package:cattle_tag/app.dart';
import 'package:cattle_tag/bits.dart';
import 'package:cattle_tag/data.dart';
import 'package:cattle_tag/herd.dart';
import 'package:cattle_tag/kit/api.dart';
import 'package:cattle_tag/kit/session.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

import 'fake.dart';
import 'sync_test.dart' show Clinic, fields, a1, a2, a3, user;

late Database db;
Future<void> start(WidgetTester t, Clinic clinic, {String who = user}) async {
  tallPhone(t, 1800);
  sqfliteFfiInit();
  await t.pumpWidget(ProviderScope(retry: (_, _) => null, overrides: [
    apiProvider.overrideWithValue(Api('http://api.test', MemoryVault({Api.refreshKey: 'r', 'user': who}), client: FakeServer(clinic.routes).client, wait: Duration.zero)),
    openDbProvider.overrideWithValue((_) async => db = await databaseFactoryFfiNoIsolate.openDatabase(inMemoryDatabasePath, options: OpenDatabaseOptions(version: Herd.schema, onCreate: Herd.create, singleInstance: false))),
  ], child: const CattleApp()));
  await settle(t);
  addTearDown(() => t.pumpWidget(const SizedBox()));
}

/// The database answers in real time, so the clock of the test has to let it.
Future<void> settle(WidgetTester t) async {
  for (var i = 0; i < 15; i++) {
    await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 4)));
    await t.pump(const Duration(milliseconds: 100));
  }
}

final box = find.widgetWithText(TextField, '15-digit number');
Future<void> scan(WidgetTester t, String n) async {
  await t.enterText(box, n);
  await t.testTextInput.receiveAction(TextInputAction.done);
  await t.pump();
}

void main() {
  testWidgets('saves a run of scans without signal and tells where they are', (t) async {
    final clinic = Clinic()..up = false;
    await start(t, clinic);
    expect(find.textContaining('No signal'), findsOneWidget);
    for (final n in [a1, a2, a3]) {
      await scan(t, n);
    }
    await settle(t);
    expect(find.text('This session: 3 animals saved'), findsOneWidget);
    expect(find.text('3 records on this phone only. No signal'), findsOneWidget);
    expect(t.widget<TextField>(box).controller!.text, isEmpty);
    clinic.up = true;
    await t.tap(find.byTooltip('Send and check now'));
    await settle(t);
    expect(clinic.records.values.map((r) => r['eid']), [a1, a2, a3]);
    expect(find.textContaining('All sent'), findsOneWidget);
  });
  testWidgets('with a reader the number box takes the focus back when nothing else has it', (t) async {
    await start(t, Clinic());
    await t.tap(find.byType(Switch));
    await settle(t);
    FocusManager.instance.primaryFocus!.unfocus();
    await settle(t);
    await scan(t, a1);
    await settle(t);
    expect(find.text('This session: 1 animal saved'), findsOneWidget);
    final f = t.widget<TextField>(box).focusNode!;
    expect(f.hasFocus, isTrue);
    await t.tap(find.widgetWithText(TextField, 'Visual tag on this animal (optional)'));
    await settle(t);
    expect(f.hasFocus, isFalse);
  });
  testWidgets('a repeated or misread number is refused without stopping the next one', (t) async {
    final sounds = <String>[];
    t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (c) async {
      if (c.method == 'SystemSound.play') sounds.add('${c.arguments}');
      return null;
    });
    addTearDown(() => t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
    await start(t, Clinic());
    await scan(t, a1);
    await scan(t, a1);
    await settle(t);
    // Once beside the number box, once in the list.
    expect(find.textContaining('Not saved: Already recorded on'), findsOneWidget);
    expect(find.textContaining('Already recorded on'), findsNWidgets(2));
    await scan(t, '84000300000');
    await settle(t);
    expect(find.text('EID must be 15 digits, this has 11'), findsOneWidget);
    await scan(t, a2);
    await settle(t);
    expect(find.text('This session: 2 animals saved, 1 not saved'), findsOneWidget);
    expect(sounds, ['SystemSoundType.click', 'SystemSoundType.alert', 'SystemSoundType.alert', 'SystemSoundType.click']);
  });
  testWidgets('a reader that never presses Enter still saves', (t) async {
    await start(t, Clinic());
    await t.tap(find.byType(Switch));
    await settle(t);
    await t.enterText(box, 'LA 840 003 000 000 001');
    await t.pump(const Duration(milliseconds: 100));
    expect(find.text('This session: 1 animal saved'), findsNothing);
    await settle(t);
    expect(find.text('This session: 1 animal saved'), findsOneWidget);
  });
  testWidgets('group details go on every animal and the reason for a second tag is required', (t) async {
    final clinic = Clinic();
    await start(t, clinic);
    await t.tap(find.text('Change'));
    await settle(t);
    await t.enterText(find.widgetWithText(TextField, 'Breed'), 'Angus');
    await t.enterText(find.widgetWithText(TextField, 'Age'), '14');
    await settle(t);
    await t.tap(find.text('Done'));
    await settle(t);
    expect(find.text('Angus, 14 months'), findsOneWidget);
    await t.tap(find.text('This tag replaces an old one'));
    await t.pump();
    await t.enterText(find.widgetWithText(TextField, 'Old tag number'), a3);
    await scan(t, a1);
    await settle(t);
    expect(find.text('Say why the animal got a second tag'), findsOneWidget);
    await t.enterText(find.widgetWithText(TextField, 'Why a second tag?'), 'Lost tag');
    await scan(t, a1);
    await settle(t);
    await t.pump(const Duration(seconds: 3));
    await settle(t);
    expect(clinic.records.values.single, allOf(containsPair('breed', 'Angus'), containsPair('ageValue', 14), containsPair('ageUnit', 'M'), containsPair('replacesId', a3), containsPair('replaceNote', 'Lost tag'), containsPair('vetId', 'u1')));
  });
  testWidgets('shows both versions of a record changed in two places', (t) async {
    final clinic = Clinic()..put('00000000-0000-4000-8000-000000000001', fields(a1), 1);
    await start(t, clinic);
    final id = clinic.records.keys.single;
    await t.runAsync(() => Herd(db, () {}).edit(id, fields(a1, {'breed': 'Angus'})));
    clinic.put(id, fields(a1, {'breed': 'Hereford'}), 2);
    await t.tap(find.byTooltip('Send and check now'));
    await settle(t);
    await t.tap(find.text('Records'));
    await settle(t);
    expect(find.text('1 need a decision'), findsOneWidget);
    await t.tap(find.byType(EidPlate).last);
    await settle(t);
    expect(find.text('This phone: Angus'), findsOneWidget);
    expect(find.text('Clinic: Hereford'), findsOneWidget);
    await t.tap(find.text('Keep this phone\'s version'));
    await t.pump(const Duration(seconds: 3));
    await settle(t);
    expect(clinic.records[id], allOf(containsPair('breed', 'Angus'), containsPair('version', 3)));
    expect(find.text('At the clinic'), findsOneWidget);
  });
  testWidgets('staff must choose the vet before the first animal', (t) async {
    final clinic = Clinic()..role = 'STAFF';
    await start(t, clinic, who: user.replaceFirst('VET', 'STAFF'));
    await scan(t, a1);
    await settle(t);
    expect(find.text('Same for the whole group'), findsOneWidget);
    expect(t.widget<TextField>(box).controller!.text, a1, reason: 'the scanned number is not lost');
  });
  testWidgets('works at twice the text size', (t) async {
    t.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
    await start(t, Clinic());
    await scan(t, a1);
    await settle(t);
    await t.tap(find.text('Records'));
    await settle(t);
    expect(t.takeException(), isNull);
  });
}
