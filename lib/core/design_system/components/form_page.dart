import 'package:material_ui/material_ui.dart';

import '../tokens.dart';

/// Title and supporting line at the top of a form screen.
class ScreenHeader extends StatelessWidget {
  const ScreenHeader(
      {super.key, required this.title, this.subtitle, this.leading});

  final String title;
  final String? subtitle;
  final Widget? leading;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (leading != null) ...[leading!, const SizedBox(height: Space.xl)],
        Semantics(header: true, child: Text(title, style: t.headlineMedium)),
        if (subtitle != null) ...[
          const SizedBox(height: Space.sm),
          Text(subtitle!,
              style: t.bodyMedium!.copyWith(color: context.colors.textMuted)),
        ],
      ],
    );
  }
}

/// Scrollable, width-limited page for forms and short flows. Keeps content readable on tablets and
/// the web, and scrolls instead of overflowing when the keyboard is open.
class FormPage extends StatelessWidget {
  const FormPage({
    super.key,
    required this.children,
    this.title,
    this.showBack = false,
    this.actions,
    this.padding =
        const EdgeInsets.fromLTRB(Space.xl, Space.lg, Space.xl, Space.xxl),
  });

  final List<Widget> children;

  /// App-bar title. Omit for a bare page (the content then carries its own [ScreenHeader]).
  final String? title;
  final bool showBack;
  final List<Widget>? actions;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: (title != null || showBack || actions != null)
          ? AppBar(
              automaticallyImplyLeading: showBack,
              title: title == null ? null : Text(title!),
              actions: actions,
            )
          : null,
      body: SafeArea(
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: SingleChildScrollView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: padding,
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: children),
            ),
          ),
        ),
      ),
    );
  }
}
