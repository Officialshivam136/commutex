import 'package:commutex/core/design_system/design_system.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

Widget _host(Widget child) => MaterialApp(
      theme: AppTheme.light(brandFont: false),
      home: Scaffold(
          body: Padding(padding: const EdgeInsets.all(16), child: child)),
    );

void main() {
  group('OtpField', () {
    testWidgets(
        'accepts digits only, fills the boxes, and reports completion once per full code',
        (tester) async {
      final controller = TextEditingController();
      final completed = <String>[];
      await tester.pumpWidget(
          _host(OtpField(controller: controller, onCompleted: completed.add)));

      await tester.enterText(find.byType(TextField), '12a3-');
      await tester.pump();
      expect(controller.text, '123');
      expect(completed, isEmpty);
      for (final d in ['1', '2', '3']) {
        expect(find.text(d), findsOneWidget, reason: 'box for $d');
      }

      await tester.enterText(find.byType(TextField), '123456789');
      await tester.pump();
      expect(controller.text, '123456');
      expect(completed, ['123456']);

      controller.clear();
      await tester.pump();
      await tester.enterText(find.byType(TextField), '654321');
      await tester.pump();
      expect(completed, ['123456', '654321']);
    });

    testWidgets(
        'shows an error under the boxes and exposes a labelled text field',
        (tester) async {
      final handle = tester.ensureSemantics();
      await tester.pumpWidget(_host(OtpField(
        controller: TextEditingController(),
        onCompleted: (_) {},
        errorText: "That code isn't right.",
      )));
      expect(find.text("That code isn't right."), findsOneWidget);
      expect(
          find.bySemanticsLabel('Verification code, 6 digits'), findsOneWidget);
      handle.dispose();
    });

    testWidgets('ignores input while disabled', (tester) async {
      final controller = TextEditingController();
      await tester.pumpWidget(_host(OtpField(
          controller: controller, onCompleted: (_) {}, enabled: false)));
      expect(tester.widget<TextField>(find.byType(TextField)).enabled, isFalse);
    });
  });

  group('InlineBanner', () {
    testWidgets(
        'shows its message with a tone-specific icon and announces itself',
        (tester) async {
      final handle = tester.ensureSemantics();
      await tester.pumpWidget(_host(const Column(children: [
        InlineBanner('Went wrong', tone: BannerTone.error),
        InlineBanner('All good', tone: BannerTone.success),
        InlineBanner('Careful', tone: BannerTone.warning),
        InlineBanner('FYI'),
      ])));
      expect(find.text('Went wrong'), findsOneWidget);
      expect(find.byIcon(Icons.error_outline), findsOneWidget);
      expect(find.byIcon(Icons.check_circle_outline), findsOneWidget);
      expect(find.byIcon(Icons.warning_amber_rounded), findsOneWidget);
      expect(find.byIcon(Icons.info_outline), findsOneWidget);
      expect(
        tester
                .getSemantics(find.text('Went wrong'))
                .flagsCollection
                .isLiveRegion ||
            tester
                .getSemantics(find
                    .ancestor(
                        of: find.text('Went wrong'),
                        matching: find.byType(Semantics))
                    .first)
                .flagsCollection
                .isLiveRegion,
        isTrue,
      );
      handle.dispose();
    });
  });

  group('PasswordField', () {
    testWidgets(
        'hides the text by default and toggles visibility with an accessible control',
        (tester) async {
      final controller = TextEditingController(text: 'secret');
      await tester.pumpWidget(
          _host(PasswordField(label: 'Password', controller: controller)));
      TextField field() => tester.widget<TextField>(find.byType(TextField));

      expect(field().obscureText, isTrue);
      expect(field().enableSuggestions, isFalse);
      await tester.tap(find.byTooltip('Show password'));
      await tester.pump();
      expect(field().obscureText, isFalse);
      await tester.tap(find.byTooltip('Hide password'));
      await tester.pump();
      expect(field().obscureText, isTrue);
    });
  });

  group('FormPage', () {
    testWidgets(
        'keeps content a readable width on wide screens and scrolls when it is tall',
        (tester) async {
      tester.view.physicalSize = const Size(1200, 400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light(brandFont: false),
        home: FormPage(children: [
          for (var i = 0; i < 30; i++)
            SizedBox(height: 48, child: Text('row $i')),
        ]),
      ));
      expect(tester.getSize(find.byType(Column).first).width,
          lessThanOrEqualTo(480));
      expect(tester.getTopLeft(find.text('row 29')).dy,
          greaterThan(400)); // below the 400px viewport
      await tester.drag(
          find.byType(SingleChildScrollView), const Offset(0, -2000));
      await tester.pump();
      expect(tester.getTopLeft(find.text('row 29')).dy,
          lessThan(400)); // scrolled into view
    });
  });

  testWidgets('BrandMark is labelled for screen readers', (tester) async {
    final handle = tester.ensureSemantics();
    await tester.pumpWidget(_host(const BrandMark()));
    expect(find.bySemanticsLabel('CommuteX'), findsOneWidget);
    handle.dispose();
  });
}
