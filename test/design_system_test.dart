import 'package:commutex/core/design_system/design_system.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

Widget _host(Widget child, {bool dark = false, bool reduceMotion = false}) =>
    MaterialApp(
      theme: AppTheme.light(brandFont: false),
      darkTheme: AppTheme.dark(brandFont: false),
      themeMode: dark ? ThemeMode.dark : ThemeMode.light,
      home: MediaQuery(
        data: MediaQueryData(disableAnimations: reduceMotion),
        child: Scaffold(body: child),
      ),
    );

void main() {
  testWidgets('AppButton fires onPressed when enabled', (t) async {
    var taps = 0;
    await t.pumpWidget(_host(AppButton(label: 'Go', onPressed: () => taps++)));
    await t.tap(find.text('Go'));
    expect(taps, 1);
  });

  testWidgets('AppButton ignores taps while loading and when disabled',
      (t) async {
    var taps = 0;
    await t.pumpWidget(
        _host(AppButton(label: 'Go', loading: true, onPressed: () => taps++)));
    await t.pump(const Duration(milliseconds: 200));
    await t.tap(find.byType(AppButton));
    expect(taps, 0);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);

    await t.pumpWidget(_host(const AppButton(label: 'Go', onPressed: null)));
    await t.tap(find.text('Go'), warnIfMissed: false);
    expect(taps, 0);
  });

  testWidgets('EmptyState and ErrorState render and retry works', (t) async {
    var retried = false;
    await t.pumpWidget(_host(
        const EmptyState(title: 'No rides', message: 'Try a wider window')));
    expect(find.text('No rides'), findsOneWidget);

    await t.pumpWidget(
        _host(ErrorState(message: 'Offline', onRetry: () => retried = true)));
    await t.tap(find.text('Try again'));
    expect(retried, isTrue);
  });

  testWidgets('Skeleton animates, and is static with reduced motion',
      (t) async {
    await t.pumpWidget(_host(const Skeleton(width: 100)));
    await t.pump(const Duration(milliseconds: 300));
    expect(t.hasRunningAnimations, isTrue);

    await t.pumpWidget(_host(const Skeleton(width: 100), reduceMotion: true));
    await t.pump();
    await t.pump(const Duration(milliseconds: 300));
    expect(t.hasRunningAnimations, isFalse);
  });

  testWidgets('AppAvatar shows initials and verified semantics', (t) async {
    await t
        .pumpWidget(_host(const AppAvatar(name: 'Dana Rao', verified: true)));
    expect(find.text('DR'), findsOneWidget);
    expect(
        find.bySemanticsLabel('Dana Rao, approved by company'), findsOneWidget);
    expect(const AppAvatar(name: '  ').initials, '?');
  });

  testWidgets('AppAvatar without company approval is announced by name only',
      (t) async {
    await t.pumpWidget(_host(const AppAvatar(name: 'Dana Rao')));
    expect(find.bySemanticsLabel('Dana Rao'), findsOneWidget);
    expect(find.byIcon(Icons.verified), findsNothing);
  });

  testWidgets('AppTextField shows error instead of helper', (t) async {
    await t.pumpWidget(_host(const AppTextField(
        label: 'Email', helper: 'Use work email', errorText: 'Invalid')));
    expect(find.text('Invalid'), findsOneWidget);
    expect(find.text('Use work email'), findsNothing);
  });

  testWidgets('Dark theme exposes dark colour roles', (t) async {
    late AppColors c;
    await t.pumpWidget(_host(Builder(builder: (ctx) {
      c = ctx.colors;
      return const SizedBox();
    }), dark: true));
    expect(c.background, AppColors.dark.background);
    expect(c.background, isNot(AppColors.light.background));
  });
}
