import 'package:material_ui/material_ui.dart';

import '../tokens.dart';

/// Shimmering placeholder block. Static when the OS requests reduced motion.
class Skeleton extends StatefulWidget {
  const Skeleton(
      {super.key, this.width, this.height = 16, this.radius = Radii.sm});
  final double? width;
  final double height;
  final double radius;

  /// A card-shaped placeholder for list loading states.
  static Widget card({double height = 96}) =>
      Skeleton(height: height, radius: Radii.lg, width: double.infinity);

  @override
  State<Skeleton> createState() => _SkeletonState();
}

class _SkeletonState extends State<Skeleton>
    with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl = AnimationController(
      vsync: this, duration: const Duration(milliseconds: 1400));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.of(context).disableAnimations) {
      _ctrl.stop();
    } else if (!_ctrl.isAnimating) {
      _ctrl.repeat();
    }
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Semantics(
      label: 'Loading',
      child: ExcludeSemantics(
        child: AnimatedBuilder(
          animation: _ctrl,
          builder: (_, __) => Container(
            width: widget.width,
            height: widget.height,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(widget.radius),
              gradient: LinearGradient(
                begin: Alignment(-1.5 + 3 * _ctrl.value, 0),
                end: Alignment(-0.5 + 3 * _ctrl.value, 0),
                colors: [
                  c.surfaceAlt,
                  c.border.withValues(alpha: 0.7),
                  c.surfaceAlt
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
