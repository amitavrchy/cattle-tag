// Runs the real app on a phone or emulator against a local API with demo data: flutter test integration_test
import 'package:cattle_tag/app.dart';
import 'package:cattle_tag/bits.dart';
import 'package:cattle_tag/kit/api.dart';
import 'package:cattle_tag/kit/session.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:material_ui/material_ui.dart';

/// The real API, with a switch for the signal.
class _Api extends Api {
  _Api(super.base, super.vault);
  bool signal = true;
  ApiError get _none => ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  @override
  Future<dynamic> post(String path, [Object? body, Duration? limit]) => signal ? super.post(path, body, limit) : throw _none;
  @override
  Future<dynamic> get(String path) => signal ? super.get(path) : throw _none;
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  testWidgets('tags without signal, survives a restart, syncs, and settles a conflict', (t) async {
    Future<void> until(Finder f, {int seconds = 20}) async {
      for (var i = 0; i < seconds * 5 && f.evaluate().isEmpty; i++) {
        await t.pump(const Duration(milliseconds: 200));
      }
      if (f.evaluate().isEmpty) debugPrint('ON SCREEN ${[for (final w in t.widgetList<Text>(find.byType(Text))) w.data ?? w.textSpan?.toPlainText()].join(' | ')}');
      expect(f, findsWidgets);
    }

    Future<void> shot(String name) async {
      FocusManager.instance.primaryFocus?.unfocus();
      await t.pump(const Duration(milliseconds: 700));
      debugPrint('SHOT $name');
      await Future<void>.delayed(const Duration(milliseconds: 1500));
    }

    Future<void> press(Finder f) async {
      // A focused text box pulls the page back to itself.
      FocusManager.instance.primaryFocus?.unfocus();
      await t.pump(const Duration(milliseconds: 300));
      // Long pages only build what is near the screen.
      if (f.evaluate().isEmpty) await t.scrollUntilVisible(f, 300, scrollable: find.descendant(of: find.byType(ListView).last, matching: find.byType(Scrollable)).first);
      await t.ensureVisible(f);
      await t.pump(const Duration(milliseconds: 400));
      await t.tap(f);
      await t.pump(const Duration(milliseconds: 600));
    }

    final box = find.widgetWithText(TextField, '15-digit number'), stamp = (DateTime.now().millisecondsSinceEpoch % 10000000).toString().padLeft(7, '0');
    String eid(int i) => '8400032$stamp$i';
    Future<void> scan(String n) async {
      await t.enterText(box, n);
      await t.testTextInput.receiveAction(TextInputAction.done);
      await t.pump(const Duration(milliseconds: 150));
    }

    final api = _Api(defaultApiUrl(3003), MemoryVault());
    Future<void> open() => t.pumpWidget(ProviderScope(key: UniqueKey(), retry: (_, _) => null, overrides: [apiProvider.overrideWithValue(api)], child: const CattleApp()));
    await open();
    await until(find.text('Create an account'));
    await shot('login');
    await t.enterText(find.widgetWithText(TextField, 'Email'), 'vet@demo.test');
    await t.enterText(find.widgetWithText(TextField, 'Password'), 'demo-password-1');
    await press(find.widgetWithText(FilledButton, 'Sign in'));
    await until(find.textContaining('All sent'), seconds: 40);

    api.signal = false;
    await t.tap(find.byType(Switch));
    await t.pump(const Duration(milliseconds: 400));
    for (var i = 0; i < 5; i++) {
      await scan(eid(i));
    }
    await scan(eid(0));
    await until(find.text('This session: 5 animals saved, 1 not saved'));
    await until(find.textContaining('No signal'));
    await shot('chute');
    await t.showKeyboard(box);
    debugPrint('SHOT typing');
    await Future<void>.delayed(const Duration(milliseconds: 2500));

    // Close and open the app, still without signal.
    await open();
    await until(find.textContaining('5 records on this phone only'));
    api.signal = true;
    await press(find.byTooltip('Send and check now').first);
    await until(find.textContaining('All sent'), seconds: 40);

    // The clinic changes one record while the phone holds another change to it.
    final found = (await api.get('/v1/tags?search=${eid(1)}') as Json)['items'] as List, r = found.single as Json;
    await press(find.text('Records'));
    await t.enterText(find.widgetWithText(TextField, 'Search number, visual tag, owner or premises'), eid(1));
    await t.pump(const Duration(seconds: 1));
    await shot('records');
    await press(find.byType(EidPlate).last);
    await until(find.text('Edit'));
    await press(find.text('Edit'));
    await t.enterText(find.widgetWithText(TextField, 'Breed'), 'Angus');
    await api.put('/v1/tags/${r['id']}', {'baseVersion': r['version'], 'fields': {for (final k in ['eid', 'vetId', 'appliedAt']) k: r[k], 'breed': 'Hereford'}});
    await press(find.text('Save changes'));
    await until(find.text('This phone: Angus'), seconds: 30);
    expect(find.text('Clinic: Hereford'), findsOneWidget);
    await shot('conflict');
    await press(find.text('Keep this phone\'s version'));
    await until(find.text('At the clinic'), seconds: 30);
    expect((await api.get('/v1/tags/${r['id']}') as Json)['breed'], 'Angus');
    await shot('record');
    await press(find.byType(BackButton));
    await press(find.text('Requests').last);
    await shot('requests');
    await press(find.text('More').last);
    await shot('more');
    await press(find.text('Sign out'));
    await until(find.text('Create an account'));
    await until(find.text('Open as a veterinarian'));
    await press(find.text('Open as a veterinarian'));
    await until(find.textContaining('All sent'), seconds: 40);
  });
}
