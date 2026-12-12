import 'package:material_ui/material_ui.dart';

import '../tokens.dart';
import 'app_button.dart';

class _StateView extends StatelessWidget {
  const _StateView({
    required this.icon,
    required this.title,
    required this.message,
    this.actionLabel,
    this.onAction,
    this.iconColor,
  });
  final IconData icon;
  final String title, message;
  final String? actionLabel;
  final VoidCallback? onAction;
  final Color? iconColor;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = Theme.of(context).textTheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(Space.xxl),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 64,
            height: 64,
            decoration:
                BoxDecoration(color: c.surfaceAlt, shape: BoxShape.circle),
            child: Icon(icon, size: 28, color: iconColor ?? c.textMuted),
          ),
          const SizedBox(height: Space.lg),
          Text(title, style: t.titleMedium, textAlign: TextAlign.center),
          const SizedBox(height: Space.xs + 2),
          Text(message, style: t.bodySmall, textAlign: TextAlign.center),
          if (actionLabel != null) ...[
            const SizedBox(height: Space.xl),
            AppButton(
                label: actionLabel!,
                onPressed: onAction,
                expand: false,
                kind: AppButtonKind.secondary),
          ],
        ]),
      ),
    );
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.title,
    required this.message,
    this.icon = Icons.inbox_outlined,
    this.actionLabel,
    this.onAction,
  });
  final String title, message;
  final IconData icon;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) => _StateView(
      icon: icon,
      title: title,
      message: message,
      actionLabel: actionLabel,
      onAction: onAction);
}

class ErrorState extends StatelessWidget {
  const ErrorState(
      {super.key,
      required this.message,
      this.onRetry,
      this.title = 'Something went wrong'});
  final String title, message;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) => _StateView(
        icon: Icons.error_outline,
        iconColor: context.colors.danger,
        title: title,
        message: message,
        actionLabel: onRetry == null ? null : 'Try again',
        onAction: onRetry,
      );
}
