import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'data.dart';
import 'kit/account.dart';
import 'kit/session.dart';
import 'kit/ui.dart';
import 'screens/chute.dart';
import 'screens/more.dart';
import 'screens/record.dart';
import 'screens/records.dart';
import 'screens/requests.dart';

const look = Look(ink: Color(0xFF1D2422), muted: Color(0xFF55625F), ground: Color(0xFFF3F6F5), surface: Colors.white, line: Color(0xFFD5DCDA), lineStrong: Color(0xFF84918E), action: Color(0xFFFFD60A), onAction: Color(0xFF1D2422), link: Color(0xFF0B5A73), bar: Color(0xFF1D2422), good: Color(0xFF24733F), goodSoft: Color(0xFFE2F1E6), warn: Color(0xFF8A4700), warnSoft: Color(0xFFFDEEDA), bad: Color(0xFFB3231A), badSoft: Color(0xFFFBE7E4), info: Color(0xFF0B5A73), infoSoft: Color(0xFFE0EFF4), radius: 6);
const tagYellow = Color(0xFFFFD60A);

final routerProvider = Provider<GoRouter>((ref) {
  final changed = ValueNotifier(0);
  ref.listen(sessionProvider, (_, _) => changed.value++);
  final r = GoRouter(
    initialLocation: '/tag',
    refreshListenable: changed,
    redirect: (_, s) {
      final at = s.matchedLocation;
      return switch (ref.read(sessionProvider)) { Starting() => at == '/start' ? null : '/start', SignedOut() => at == '/login' ? null : '/login', SignedIn(:final user) => user.mustChangePassword ? (at == '/password' ? null : '/password') : at == '/login' || at == '/start' ? '/tag' : null };
    },
    routes: [
      GoRoute(path: '/start', builder: (_, _) => const Scaffold()),
      GoRoute(path: '/login', builder: (c, _) => SignInPage(registerAs: 'CLINIC_ADMIN', demoRoles: const ['CLINIC_ADMIN', 'VET'], orgLabel: 'Clinic name', head: Text('Tag at the chute, with or without signal.', style: c.text.headlineMedium))),
      GoRoute(path: '/password', builder: (_, _) => PasswordPage(forced: switch (ref.read(sessionProvider)) { SignedIn(:final user) => user.mustChangePassword, _ => false })),
      StatefulShellRoute.indexedStack(builder: (_, _, shell) => _Shell(shell), branches: [
        StatefulShellBranch(routes: [GoRoute(path: '/tag', builder: (_, _) => const ChutePage())]),
        StatefulShellBranch(routes: [GoRoute(path: '/records', builder: (_, _) => const RecordsPage())]),
        StatefulShellBranch(routes: [GoRoute(path: '/requests', builder: (_, _) => const RequestsPage())]),
        StatefulShellBranch(routes: [GoRoute(path: '/more', builder: (_, _) => const MorePage())]),
      ]),
      GoRoute(path: '/record/:id', builder: (_, s) => RecordPage(s.pathParameters['id']!)),
    ],
  );
  ref.onDispose(() {
    r.dispose();
    changed.dispose();
  });
  return r;
});

class _Shell extends ConsumerWidget {
  const _Shell(this.shell);
  final StatefulNavigationShell shell;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final n = ref.watch(countsProvider).value, due = ref.watch(requestsProvider).value?.where((r) => r['status'] == 'open').length ?? 0;
    Widget mark(IconData i, int n) => Badge(isLabelVisible: n > 0, label: Text('$n'), backgroundColor: context.look.bad, child: Icon(i));
    return Scaffold(
      body: shell,
      bottomNavigationBar: NavigationBar(selectedIndex: shell.currentIndex, onDestinationSelected: (i) => shell.goBranch(i, initialLocation: i == shell.currentIndex), destinations: [
        const NavigationDestination(icon: Icon(Icons.sensors), label: 'Tag cattle'),
        NavigationDestination(icon: mark(Icons.list_alt, n?.problems ?? 0), label: 'Records'),
        NavigationDestination(icon: mark(Icons.timer_outlined, due), label: 'Requests'),
        const NavigationDestination(icon: Icon(Icons.more_horiz), label: 'More'),
      ]),
    );
  }
}

class CattleApp extends ConsumerStatefulWidget {
  const CattleApp({super.key});
  @override
  ConsumerState<CattleApp> createState() => _CattleAppState();
}

class _CattleAppState extends ConsumerState<CattleApp> {
  late final _life = AppLifecycleListener(onResume: () {
    if (ref.read(userProvider) != null) ref.read(syncProvider.notifier).now().ignore();
  });
  @override
  void initState() {
    super.initState();
    _life;
  }

  @override
  void dispose() {
    _life.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Watched here so syncing goes on whatever screen is open.
    ref.listen(syncProvider, (_, _) {});
    return MaterialApp.router(title: 'Cattle Tag Records', debugShowCheckedModeBanner: false, theme: themeFor(look, 'Archivo', size: 16.5), routerConfig: ref.watch(routerProvider));
  }
}
