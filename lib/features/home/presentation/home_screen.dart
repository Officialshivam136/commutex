import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../auth/presentation/session_controller.dart';
import '../../commute/presentation/commute_providers.dart';
import '../../notifications/presentation/notification_providers.dart';
import '../../profile/domain/app_user.dart';
import '../../profile/presentation/account_screen.dart';
import '../../profile/presentation/user_avatar.dart';
import '../../vehicles/presentation/vehicle_providers.dart';

/// Landing page after sign-in: the account's real state, the next useful steps, and the way into rides.
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionControllerProvider);
    if (session is! SessionSignedIn) {
      return const Scaffold(body: SizedBox.shrink());
    }
    final user = session.user;
    final text = Theme.of(context).textTheme;
    final c = context.colors;

    // While these load (or if they fail) no nudge is shown: better silent than wrong.
    final vehicles = ref.watch(vehiclesProvider).valueOrNull;
    final commute = ref.watch(commutePreferencesProvider).valueOrNull;
    final unread = ref.watch(unreadCountProvider);
    final drives = user.profile.commuteMode == CommuteMode.driver ||
        user.profile.commuteMode == CommuteMode.both;
    final needsVehicle = drives && vehicles != null && vehicles.isEmpty;
    final needsCommute = commute != null && commute.isEmpty;

    Widget nudge(
            {required IconData icon,
            required String title,
            required String body,
            required String route,
            Color? color}) =>
        Padding(
          padding: const EdgeInsets.only(bottom: Space.lg),
          child: AppCard(
            onTap: () => context.push(route),
            child: Row(
              children: [
                Icon(icon, color: color ?? c.accent),
                const SizedBox(width: Space.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: text.titleSmall),
                      const SizedBox(height: 2),
                      Text(body, style: text.bodySmall),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right, color: c.textMuted),
              ],
            ),
          ),
        );

    return Scaffold(
      body: SafeArea(
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: ListView(
              padding: const EdgeInsets.all(Space.xl),
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Hi, ${user.firstName}',
                              style: text.headlineMedium),
                          const SizedBox(height: Space.xs),
                          Text(user.companyName ?? 'Your company',
                              style: text.bodyMedium!
                                  .copyWith(color: c.textMuted)),
                        ],
                      ),
                    ),
                    Semantics(
                      button: true,
                      label: unread > 0
                          ? 'Notifications, $unread unread'
                          : 'Notifications',
                      child: IconButton(
                        key: const Key('open-notifications'),
                        onPressed: () => context.push(Routes.notifications),
                        icon: Badge(
                          isLabelVisible: unread > 0,
                          label: Text(unread > 99 ? '99+' : '$unread'),
                          backgroundColor: c.accent,
                          textColor: c.onAccent,
                          child: const Icon(Icons.notifications_none),
                        ),
                      ),
                    ),
                    const SizedBox(width: Space.xs),
                    Semantics(
                      button: true,
                      label: 'Open account',
                      child: InkResponse(
                        onTap: () => context.push(Routes.account),
                        radius: 28,
                        child: UserAvatar(user: user, size: 44),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: Space.xl),
                AppCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Your account', style: text.titleMedium),
                      const SizedBox(height: Space.md),
                      VerificationChips(user: user),
                    ],
                  ),
                ),
                const SizedBox(height: Space.lg),
                if (needsCommute)
                  nudge(
                    icon: Icons.route_outlined,
                    title: 'Set up your commute',
                    body:
                        'Tell us when and from which area you travel, and we can find coworkers on your route.',
                    route: Routes.commute,
                  ),
                if (needsVehicle)
                  nudge(
                    icon: Icons.directions_car_outlined,
                    title: 'Add your vehicle',
                    body:
                        'You said you will offer rides. Add the car or bike you commute in.',
                    route: Routes.vehicleNew,
                  ),
                if (user.profile.emergencyContact == null)
                  nudge(
                    icon: Icons.health_and_safety_outlined,
                    title: 'Add an emergency contact',
                    body: 'Takes a minute, and you can change it anytime.',
                    route: Routes.editProfile,
                    color: c.warning,
                  ),
                nudge(
                  icon: Icons.directions_car_outlined,
                  title: 'Rides',
                  body: drives
                      ? 'Find a ride with a coworker, or offer your own seats.'
                      : 'Find a ride with a coworker on your route.',
                  route: Routes.rides,
                ),
                nudge(
                  icon: Icons.route_outlined,
                  title: 'My commute',
                  body:
                      'Your usual times and area, so we can suggest rides that fit.',
                  route: Routes.commute,
                ),
                nudge(
                  icon: Icons.badge_outlined,
                  title: 'My vehicles',
                  body: 'The car or bike you offer rides in.',
                  route: Routes.vehicles,
                ),
                nudge(
                  icon: Icons.shield_outlined,
                  title: 'Safety',
                  body:
                      'Emergency numbers, your reports, and people you have blocked.',
                  route: Routes.safety,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
