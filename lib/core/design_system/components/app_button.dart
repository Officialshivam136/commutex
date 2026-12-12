import 'package:material_ui/material_ui.dart';

import '../tokens.dart';

enum AppButtonKind { primary, secondary, ghost, danger }

/// Single button component. Shows an inline spinner while [loading] and ignores taps.
class AppButton extends StatelessWidget {
  const AppButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.kind = AppButtonKind.primary,
    this.icon,
    this.loading = false,
    this.expand = true,
  });

  final String label;
  final VoidCallback? onPressed;
  final AppButtonKind kind;
  final IconData? icon;
  final bool loading;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final (bg, fg, side) = switch (kind) {
      AppButtonKind.primary => (c.accent, c.onAccent, BorderSide.none),
      AppButtonKind.secondary => (
          c.surface,
          c.text,
          BorderSide(color: c.border)
        ),
      AppButtonKind.ghost => (Colors.transparent, c.accent, BorderSide.none),
      AppButtonKind.danger => (c.danger, Colors.white, BorderSide.none),
    };
    final enabled = onPressed != null && !loading;
    final child = AnimatedSwitcher(
      duration: Motion.fast,
      child: loading
          ? SizedBox(
              key: const ValueKey('spinner'),
              width: 18,
              height: 18,
              child: CircularProgressIndicator(strokeWidth: 2, color: fg),
            )
          : Row(
              key: const ValueKey('label'),
              mainAxisSize: MainAxisSize.min,
              children: [
                if (icon != null) ...[
                  Icon(icon, size: 18),
                  const SizedBox(width: Space.sm)
                ],
                Flexible(child: Text(label, overflow: TextOverflow.ellipsis)),
              ],
            ),
    );
    final button = Semantics(
      button: true,
      enabled: enabled,
      label: loading ? '$label, loading' : label,
      child: ExcludeSemantics(
        child: Opacity(
          opacity: onPressed == null ? 0.5 : 1,
          child: Material(
            color: bg,
            shape:
                RoundedRectangleBorder(borderRadius: Radii.control, side: side),
            child: InkWell(
              borderRadius: Radii.control,
              onTap: enabled ? onPressed : null,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 48),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                      horizontal: Space.xl, vertical: Space.md),
                  child: DefaultTextStyle.merge(
                    style: Theme.of(context)
                        .textTheme
                        .labelLarge!
                        .copyWith(color: fg),
                    child: IconTheme.merge(
                      data: IconThemeData(color: fg),
                      child: Center(widthFactor: 1, child: child),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    return expand ? SizedBox(width: double.infinity, child: button) : button;
  }
}
