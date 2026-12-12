import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design_system/design_system.dart';
import 'session_controller.dart';

/// Shown while the app looks for a stored session. If the server cannot be reached the user can
/// retry, rather than being signed out for something that is not their fault.
class SplashScreen extends ConsumerWidget {
  const SplashScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionControllerProvider);
    final text = Theme.of(context).textTheme;

    if (session is SessionBootFailed) {
      return Scaffold(
        body: SafeArea(
          child: ErrorState(
            title: "Can't connect",
            message: session.message,
            onRetry: () =>
                ref.read(sessionControllerProvider.notifier).restore(),
          ),
        ),
      );
    }

    return Scaffold(
      body: Center(
        child: TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: 1),
          duration: Motion.slow,
          curve: Motion.curve,
          builder: (context, t, child) => Opacity(
            opacity: t,
            child: Transform.translate(
                offset: Offset(0, (1 - t) * 8), child: child),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const BrandMark(size: 84),
              const SizedBox(height: Space.xl),
              Text('CommuteX', style: text.headlineMedium),
              const SizedBox(height: Space.xs),
              Text(
                'Your daily commute, shared with trusted coworkers.',
                style: text.bodySmall,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: Space.xxl),
              const SizedBox(
                  width: 22,
                  height: 22,
                  child: CircularProgressIndicator(strokeWidth: 2.4)),
            ],
          ),
        ),
      ),
    );
  }
}
