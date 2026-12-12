import 'package:material_ui/material_ui.dart';

import '../tokens.dart';

enum BannerTone { error, info, success, warning }

/// A message that stays on the page (unlike a snackbar), announced to screen readers when it appears.
class InlineBanner extends StatelessWidget {
  const InlineBanner(this.message, {super.key, this.tone = BannerTone.info});

  final String message;
  final BannerTone tone;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final (color, icon) = switch (tone) {
      BannerTone.error => (c.danger, Icons.error_outline),
      BannerTone.info => (c.info, Icons.info_outline),
      BannerTone.success => (c.success, Icons.check_circle_outline),
      BannerTone.warning => (c.warning, Icons.warning_amber_rounded),
    };
    return Semantics(
      liveRegion: true,
      container: true,
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.all(Space.md),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.10),
          borderRadius: Radii.control,
          border: Border.all(color: color.withValues(alpha: 0.30)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, size: 20, color: color),
            const SizedBox(width: Space.md),
            Expanded(
              child:
                  Text(message, style: Theme.of(context).textTheme.bodyMedium),
            ),
          ],
        ),
      ),
    );
  }
}
