import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design_system/design_system.dart';
import '../../commute/domain/commute.dart';
import '../../profile/presentation/user_avatar.dart';
import '../../vehicles/domain/vehicle.dart';
import '../domain/ride.dart';

/// A coworker's avatar: their photo when the server shares it, otherwise initials.
class PersonAvatar extends ConsumerWidget {
  const PersonAvatar(this.person, {super.key, this.size = 40});

  final Person person;
  final double size;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final path = person.photoUrl;
    final bytes =
        path == null ? null : ref.watch(avatarBytesProvider(path)).valueOrNull;
    return AppAvatar(
        name: person.name,
        size: size,
        image: bytes == null ? null : MemoryImage(bytes));
  }
}

/// "Indiranagar, Koramangala to Acme Tech Park" (morning) or the reverse (evening).
String routeSummary(Ride ride) {
  final areas = ride.areas.map((a) => a.name).join(', ');
  return ride.direction == CommuteDirection.morning
      ? '$areas to ${ride.office.name}'
      : '${ride.office.name} to $areas';
}

String seatsLabel(Ride ride) {
  if (ride.isFull) return 'Full';
  final n = ride.seatsAvailable;
  return '$n ${n == 1 ? 'seat' : 'seats'} free';
}

StatusChip bookingChip(BookingStatus s) => switch (s) {
      BookingStatus.requested =>
        StatusChip(s.label, tone: ChipTone.warning, icon: Icons.hourglass_top),
      BookingStatus.confirmed => StatusChip(s.label,
          tone: ChipTone.success, icon: Icons.check_circle_outline),
      BookingStatus.declined => StatusChip(s.label, tone: ChipTone.danger),
      BookingStatus.cancelled => StatusChip(s.label),
    };

StatusChip verificationChip(VerificationStatus v, {String? company}) =>
    switch (v) {
      VerificationStatus.verified => StatusChip(
          company == null
              ? 'Vehicle checked by company'
              : 'Checked by $company',
          tone: ChipTone.success,
          icon: Icons.verified_outlined),
      VerificationStatus.rejected =>
        const StatusChip('Vehicle rejected', tone: ChipTone.danger),
      VerificationStatus.selfDeclared =>
        const StatusChip('Vehicle self-declared'),
    };

/// One ride in a list.
class RideCard extends StatelessWidget {
  const RideCard(
      {super.key, required this.ride, required this.onTap, this.booking});

  final Ride ride;
  final VoidCallback onTap;

  /// The viewer's own booking to show on the card (for trips), if not already on the ride.
  final Booking? booking;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final c = context.colors;
    // A trip always shows its own booking. Elsewhere only a live one counts: a request you withdrew or that was
    // declined says nothing about a ride you can still join.
    final live = ride.myBooking != null && ride.myBooking!.status.isActive
        ? ride.myBooking
        : null;
    final mine = booking ?? live;
    final bike = ride.vehicle?.category == VehicleCategory.twoWheeler;
    return AppCard(
      onTap: onTap,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                    '${rideDay(ride.departureAt)} · ${rideTime(ride.departureAt)}',
                    style: text.titleMedium),
              ),
              if (ride.state == RideState.cancelled)
                const StatusChip('Cancelled', tone: ChipTone.danger)
              else if (mine != null)
                bookingChip(mine.status)
              else if (ride.state == RideState.departed)
                const StatusChip('Departed', icon: Icons.history)
              else if (ride.isMine &&
                  ride.isOpen &&
                  ride.pendingRequests.isNotEmpty)
                StatusChip('${ride.pendingRequests.length} to answer',
                    tone: ChipTone.warning)
              else
                StatusChip(seatsLabel(ride),
                    tone: ride.isFull ? ChipTone.neutral : ChipTone.accent),
            ],
          ),
          const SizedBox(height: Space.xs),
          Text(routeSummary(ride), style: text.bodyMedium),
          const SizedBox(height: Space.md),
          Row(
            children: [
              if (!ride.isMine) ...[
                PersonAvatar(ride.driver, size: 28),
                const SizedBox(width: Space.sm),
                Flexible(
                    child: Text(ride.driver.name,
                        style: text.bodySmall,
                        overflow: TextOverflow.ellipsis)),
                const SizedBox(width: Space.md),
              ],
              if (ride.vehicle != null) ...[
                Icon(bike ? Icons.two_wheeler : Icons.directions_car_outlined,
                    size: 16, color: c.textMuted),
                const SizedBox(width: Space.xs),
                Flexible(
                    child: Text(ride.vehicle!.title,
                        style: text.bodySmall,
                        overflow: TextOverflow.ellipsis)),
              ],
              if (ride.isMine) ...[
                const Spacer(),
                Text(
                    '${ride.seatsAvailable} of ${ride.seatsOffered} seats free',
                    style: text.bodySmall),
              ],
            ],
          ),
          if (ride.match != null && ride.match!.reasons.isNotEmpty) ...[
            const SizedBox(height: Space.sm),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(Icons.auto_awesome_outlined, size: 14, color: c.accent),
                const SizedBox(width: Space.xs),
                Expanded(
                    child: Text(ride.match!.reasons.join(' · '),
                        style: text.bodySmall!.copyWith(color: c.accent))),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// Shared scrolling body with pull-to-refresh and the app's 480-wide column.
class RideListBody extends StatelessWidget {
  const RideListBody(
      {super.key, required this.children, required this.onRefresh});

  final List<Widget> children;
  final Future<void> Function() onRefresh;

  @override
  Widget build(BuildContext context) => RefreshIndicator(
        onRefresh: onRefresh,
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding:
                  const EdgeInsets.fromLTRB(Space.xl, Space.lg, Space.xl, 96),
              children: children,
            ),
          ),
        ),
      );
}
