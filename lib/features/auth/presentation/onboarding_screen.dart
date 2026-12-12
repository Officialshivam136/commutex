import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import 'session_controller.dart';

class _Slide {
  const _Slide(this.icon, this.title, this.body);
  final IconData icon;
  final String title;
  final String body;
}

const _slides = [
  _Slide(
    Icons.groups_rounded,
    'Your daily commute, shared with trusted coworkers',
    'Travel with people from your own company, on routes and schedules that fit.',
  ),
  _Slide(
    Icons.alt_route_rounded,
    'Rides that fit your route',
    'We suggest matches by pickup distance, timing and detour. Nothing is booked until the driver accepts.',
  ),
  _Slide(
    Icons.verified_user_outlined,
    'Private and safe by design',
    'Only coworkers in your company see your rides, and your company never sees your home address.',
  ),
];

class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});

  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  final _pages = PageController();
  int _index = 0;

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  Future<void> _finish(String route) async {
    await ref.read(onboardingSeenProvider.notifier).markSeen();
    if (mounted) context.go(route);
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final c = context.colors;
    final last = _index == _slides.length - 1;

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: Column(
              children: [
                Align(
                  alignment: Alignment.centerRight,
                  child: Padding(
                    padding: const EdgeInsets.all(Space.sm),
                    child: TextButton(
                      onPressed: () => _finish(Routes.login),
                      child: const Text('Skip'),
                    ),
                  ),
                ),
                Expanded(
                  child: PageView.builder(
                    controller: _pages,
                    itemCount: _slides.length,
                    onPageChanged: (i) => setState(() => _index = i),
                    itemBuilder: (context, i) {
                      final s = _slides[i];
                      return Padding(
                        padding:
                            const EdgeInsets.symmetric(horizontal: Space.xl),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Container(
                              width: 132,
                              height: 132,
                              decoration: BoxDecoration(
                                  color: c.accentSoft, shape: BoxShape.circle),
                              child: Icon(s.icon, size: 60, color: c.accent),
                            ),
                            const SizedBox(height: Space.xxl),
                            Semantics(
                              header: true,
                              child: Text(s.title,
                                  style: text.headlineSmall,
                                  textAlign: TextAlign.center),
                            ),
                            const SizedBox(height: Space.md),
                            Text(
                              s.body,
                              style:
                                  text.bodyLarge!.copyWith(color: c.textMuted),
                              textAlign: TextAlign.center,
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    for (var i = 0; i < _slides.length; i++)
                      AnimatedContainer(
                        duration: Motion.base,
                        margin: const EdgeInsets.symmetric(horizontal: 3),
                        width: i == _index ? 22 : 8,
                        height: 8,
                        decoration: BoxDecoration(
                          color: i == _index ? c.accent : c.border,
                          borderRadius: BorderRadius.circular(Radii.pill),
                        ),
                      ),
                  ],
                ),
                Padding(
                  padding: const EdgeInsets.all(Space.xl),
                  child: Column(
                    children: [
                      AppButton(
                        label: last ? 'Get started' : 'Next',
                        onPressed: last
                            ? () => _finish(Routes.register)
                            : () => _pages.nextPage(
                                duration: Motion.base, curve: Motion.curve),
                      ),
                      const SizedBox(height: Space.sm),
                      AppButton(
                        label: 'I already have an account',
                        kind: AppButtonKind.ghost,
                        onPressed: () => _finish(Routes.login),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
