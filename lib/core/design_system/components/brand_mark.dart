import 'package:material_ui/material_ui.dart';

import '../tokens.dart';

/// The CommuteX mark: two overlapping circles (two people, one journey) on an accent tile.
class BrandMark extends StatelessWidget {
  const BrandMark({super.key, this.size = 72});

  final double size;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final dot = size * 0.40;
    return Semantics(
      label: 'CommuteX',
      image: true,
      child: ExcludeSemantics(
        child: Container(
          width: size,
          height: size,
          decoration: BoxDecoration(
              color: c.accent,
              borderRadius: BorderRadius.circular(size * 0.28)),
          child: Stack(
            alignment: Alignment.center,
            children: [
              Positioned(
                left: size * 0.17,
                child: Container(
                    width: dot,
                    height: dot,
                    decoration: BoxDecoration(
                        color: c.onAccent, shape: BoxShape.circle)),
              ),
              Positioned(
                right: size * 0.17,
                child: Container(
                  width: dot,
                  height: dot,
                  decoration: BoxDecoration(
                    color: c.onAccent.withValues(alpha: 0.45),
                    shape: BoxShape.circle,
                    border: Border.all(color: c.accent, width: size * 0.03),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
