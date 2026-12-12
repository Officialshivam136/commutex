import 'package:material_ui/material_ui.dart';

import '../tokens.dart';

/// Avatar with initials fallback and optional "company approved" badge. Pass [image] to show a photo;
/// the initials remain underneath while it loads or if it fails.
class AppAvatar extends StatelessWidget {
  const AppAvatar(
      {super.key,
      required this.name,
      this.image,
      this.size = 40,
      this.verified = false});

  final String name;
  final ImageProvider? image;
  final double size;
  final bool verified;

  String get initials {
    final parts =
        name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    if (parts.isEmpty) return '?';
    final a = parts.first[0];
    final b = parts.length > 1 ? parts.last[0] : '';
    return (a + b).toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final avatar = CircleAvatar(
      radius: size / 2,
      backgroundColor: c.accentSoft,
      foregroundImage: image,
      child: Text(initials,
          style: Theme.of(context)
              .textTheme
              .labelLarge!
              .copyWith(color: c.accent, fontSize: size * 0.36)),
    );
    return Semantics(
      label: verified ? '$name, approved by company' : name,
      child: ExcludeSemantics(
        child: verified
            ? Stack(clipBehavior: Clip.none, children: [
                avatar,
                Positioned(
                  right: -2,
                  bottom: -2,
                  child: Container(
                    decoration:
                        BoxDecoration(color: c.surface, shape: BoxShape.circle),
                    child: Icon(Icons.verified,
                        size: size * 0.38, color: c.accent),
                  ),
                ),
              ])
            : avatar,
      ),
    );
  }
}
