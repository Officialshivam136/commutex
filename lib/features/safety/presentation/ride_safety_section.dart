import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../rides/domain/ride.dart';
import '../../rides/presentation/ride_providers.dart';
import 'report_dialog.dart';
import 'safety_providers.dart';

/// The people on a ride the viewer can report or block: the driver, or for the driver, the confirmed riders.
List<Person> peopleToReportOn(Ride ride) => ride.isMine
    ? [for (final b in ride.confirmedRiders) b.passenger]
    : [ride.driver];

/// "Report" and "Block" for each other person on a ride.
class RideSafetySection extends ConsumerWidget {
  const RideSafetySection({super.key, required this.ride});

  final Ride ride;

  Future<void> _report(BuildContext context, Person p) async {
    final sent = await showDialog<bool>(
      context: context,
      builder: (context) => ReportDialog(
          subjectUserId: p.id, subjectName: p.name, rideId: ride.id),
    );
    if (sent == true && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content: Text('Report sent. Your company admins will review it.')));
    }
  }

  Future<void> _block(BuildContext context, WidgetRef ref, Person p) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Block ${p.name}?'),
        content: const Text(
          'You won’t see each other’s rides, and any seat between you is cancelled. They are not told. You can unblock them from Safety.',
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Cancel')),
          TextButton(
              key: const Key('confirm-block'),
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Block')),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await ref.read(safetyRepositoryProvider).block(p.id);
    } on ApiException catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
      return;
    }
    refreshRideLists(ref, rideId: ride.id);
    ref.invalidate(blockedPeopleProvider);
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content:
            Text('${p.name} is blocked. You won’t see each other’s rides.')));
    // Their rides are hidden from now on, so this one may no longer open. Leave it, even if there is nothing to go
    // back to (a refreshed page, a link from a notification).
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(Routes.rides);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final people = peopleToReportOn(ride);
    if (people.isEmpty) return const SizedBox.shrink();
    final text = Theme.of(context).textTheme;
    return AppCard(
      key: const Key('ride-safety'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Safety', style: text.titleSmall),
          for (final p in people) ...[
            const SizedBox(height: Space.xs),
            Wrap(
              spacing: Space.sm,
              children: [
                TextButton.icon(
                  key: Key('report-${p.id}'),
                  onPressed: () => _report(context, p),
                  icon: const Icon(Icons.flag_outlined, size: 18),
                  label: Text('Report ${p.name.split(' ').first}'),
                ),
                TextButton.icon(
                  key: Key('block-${p.id}'),
                  onPressed: () => _block(context, ref, p),
                  icon: const Icon(Icons.block, size: 18),
                  label: Text('Block ${p.name.split(' ').first}'),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}
