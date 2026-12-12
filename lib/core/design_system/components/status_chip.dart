import 'package:material_ui/material_ui.dart';

import '../tokens.dart';

enum ChipTone { neutral, accent, success, warning, danger, info }

/// Small status pill. Always shows text (never colour alone).
class StatusChip extends StatelessWidget {
  const StatusChip(this.label,
      {super.key, this.tone = ChipTone.neutral, this.icon});
  final String label;
  final ChipTone tone;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final fg = switch (tone) {
      ChipTone.neutral => c.textMuted,
      ChipTone.accent => c.accent,
      ChipTone.success => c.success,
      ChipTone.warning => c.warning,
      ChipTone.danger => c.danger,
      ChipTone.info => c.info,
    };
    return Container(
      padding: const EdgeInsets.symmetric(
          horizontal: Space.md - 2, vertical: Space.xs + 1),
      decoration: BoxDecoration(
        color: fg.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(Radii.pill),
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (icon != null) ...[
          Icon(icon, size: 13, color: fg),
          const SizedBox(width: Space.xs)
        ],
        Text(label,
            style:
                Theme.of(context).textTheme.labelMedium!.copyWith(color: fg)),
      ]),
    );
  }
}
