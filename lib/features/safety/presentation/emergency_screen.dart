import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../auth/presentation/session_controller.dart';
import '../../rides/domain/ride.dart';
import '../../rides/presentation/ride_widgets.dart';
import 'safety_providers.dart';

/// The number to call for police, fire or an ambulance in India.
const emergencyNumber = '112';

/// A description of a ride the person can paste to someone they trust. Never includes the full plate.
String tripShareText(Ride ride, {required String company, DateTime? now}) {
  final who = ride.isMine ? 'coworkers' : ride.driver.name;
  final v = ride.vehicle;
  final vehicle = v == null
      ? ''
      : ' Vehicle: ${v.make} ${v.model}${v.color == null || v.color!.isEmpty ? '' : ', ${v.color}'}, plate ending ${v.registrationMasked.substring(v.registrationMasked.length < 4 ? 0 : v.registrationMasked.length - 4)}.';
  return 'I’m on a CommuteX ride with $who ($company), ${rideDay(ride.departureAt, now: now).toLowerCase()} at ${rideTime(ride.departureAt)}: ${routeSummary(ride)}.$vehicle';
}

class EmergencyScreen extends ConsumerWidget {
  const EmergencyScreen({super.key});

  Future<void> _call(BuildContext context, WidgetRef ref, String number) async {
    final ok = await ref.read(phoneDialerProvider)(number);
    if (!ok && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(
              'This device can’t place calls. Dial $number from your phone.')));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionControllerProvider);
    final user = session is SessionSignedIn ? session.user : null;
    final contact = user?.profile.emergencyContact;
    final next = ref.watch(nextRideProvider).valueOrNull;
    final text = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Emergency')),
      body: SafeArea(
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(
                  Space.xl, Space.lg, Space.xl, Space.xxl),
              children: [
                Text(
                    'Get help fast. Please read: CommuteX has no emergency response team and cannot send help.',
                    style: text.bodyMedium),
                const SizedBox(height: Space.xl),
                AppButton(
                  key: const Key('call-112'),
                  label: 'Call $emergencyNumber (police, fire, ambulance)',
                  icon: Icons.phone,
                  kind: AppButtonKind.danger,
                  onPressed: () => _call(context, ref, emergencyNumber),
                ),
                const SizedBox(height: Space.md),
                if (contact != null)
                  AppButton(
                    key: const Key('call-contact'),
                    label: 'Call ${contact.name} (${contact.phone})',
                    icon: Icons.phone_outlined,
                    kind: AppButtonKind.secondary,
                    onPressed: () => _call(context, ref, contact.phone),
                  )
                else
                  AppCard(
                    onTap: () => context.push(Routes.editProfile),
                    child: Row(children: [
                      Icon(Icons.health_and_safety_outlined,
                          color: context.colors.warning),
                      const SizedBox(width: Space.md),
                      Expanded(
                          child: Text(
                              'You have no emergency contact yet. Add one so they are one tap away.',
                              style: text.bodySmall)),
                      const Icon(Icons.chevron_right),
                    ]),
                  ),
                if (next != null) ...[
                  const SizedBox(height: Space.xl),
                  AppCard(
                    key: const Key('share-trip'),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Share your trip', style: text.titleSmall),
                        const SizedBox(height: Space.sm),
                        Text(
                            tripShareText(next,
                                company: user?.companyName ?? 'my company'),
                            style: text.bodySmall),
                        const SizedBox(height: Space.md),
                        AppButton(
                          key: const Key('copy-trip'),
                          label: 'Copy trip details',
                          icon: Icons.copy,
                          kind: AppButtonKind.secondary,
                          expand: false,
                          onPressed: () async {
                            await ref.read(clipboardProvider)(tripShareText(
                                next,
                                company: user?.companyName ?? 'my company'));
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(
                                      content: Text(
                                          'Trip details copied. Paste them to someone you trust.')));
                            }
                          },
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: Space.xl),
                AppCard(
                  onTap: () => context.push(Routes.safety),
                  child: Row(children: [
                    Expanded(
                      child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('When it is not an emergency',
                                style: text.titleSmall),
                            const SizedBox(height: Space.xs),
                            Text(
                              'To report someone’s behaviour or driving, use Report on the ride page. Your company’s admins review reports; they do not respond in real time.',
                              style: text.bodySmall,
                            ),
                          ]),
                    ),
                    const Icon(Icons.chevron_right),
                  ]),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
