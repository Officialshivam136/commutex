import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/presentation/session_controller.dart';
import '../../commute/domain/commute.dart';
import '../../live_location/presentation/live_location_section.dart';
import '../domain/ride.dart';
import '../domain/ride_repository.dart';
import '../../safety/presentation/ride_safety_section.dart';
import 'rating_panel.dart';
import 'ride_providers.dart';
import 'ride_widgets.dart';

class RideDetailScreen extends ConsumerStatefulWidget {
  const RideDetailScreen({super.key, required this.rideId});

  final String rideId;

  @override
  ConsumerState<RideDetailScreen> createState() => _RideDetailScreenState();
}

class _RideDetailScreenState extends ConsumerState<RideDetailScreen> {
  String? _zoneId;
  bool _busy = false;
  String? _error;
  Timer? _poll;

  /// How often an open ride page checks for news (a seat request, an answer, a cancellation) while it is on screen.
  static const _pollEvery = Duration(seconds: 12);

  @override
  void initState() {
    super.initState();
    _poll = Timer.periodic(_pollEvery, (_) => unawaited(_refresh(quiet: true)));
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  /// Fetches the ride again without flashing a loading state. Quiet refreshes skip rides that are over.
  Future<void> _refresh({bool quiet = false}) async {
    if (!mounted) return;
    final current = ref.read(rideProvider(widget.rideId)).valueOrNull;
    if (quiet &&
        (_busy || (current != null && current.state != RideState.open))) {
      return;
    }
    try {
      final fresh = await ref.refresh(rideProvider(widget.rideId).future);
      if (!mounted) return;
      assert(fresh.id == widget.rideId);
    } catch (_) {
      // The page keeps showing what it has; a pull-to-refresh or the next tick tries again.
    }
  }

  /// Runs one action, shows its failure on the page, and refreshes everything that depends on the ride.
  Future<void> _act(Future<void> Function() action, {String? done}) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
      refreshRideLists(ref, rideId: widget.rideId);
      if (mounted && done != null) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(done)));
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
      refreshRideLists(ref, rideId: widget.rideId);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<bool> _confirm(String title, String body, String yes) async =>
      await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text(title),
          content: Text(body),
          actions: [
            TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Not now')),
            TextButton(
                key: const Key('confirm-yes'),
                onPressed: () => Navigator.pop(context, true),
                child: Text(yes)),
          ],
        ),
      ) ??
      false;

  Future<void> _cancelRide(Ride ride) async {
    // null means "keep the ride"; otherwise the (possibly empty) reason.
    final reason = await showDialog<String>(
      context: context,
      builder: (context) =>
          _CancelRideDialog(hasRiders: ride.confirmedRiders.isNotEmpty),
    );
    if (reason != null) {
      await _act(
          () async =>
              ref.read(rideRepositoryProvider).cancel(ride.id, reason: reason),
          done: 'Ride cancelled.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final ride = ref.watch(rideProvider(widget.rideId));
    final session = ref.watch(sessionControllerProvider);
    final company =
        session is SessionSignedIn ? session.user.companyName : null;
    final text = Theme.of(context).textTheme;
    final c = context.colors;

    Widget body(Ride r) {
      final repo = ref.read(rideRepositoryProvider);
      final booking = r.myBooking;
      final holding = booking != null && booking.status.isActive;
      final canAsk = !r.isMine && r.isOpen && !r.isFull && !holding;
      final zoneId = _zoneId ?? (r.areas.length == 1 ? r.areas.first.id : null);
      final bike = r.vehicle?.category.api == 'TWO_WHEELER';

      return RefreshIndicator(
        onRefresh: _refresh,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(
              Space.xl, Space.lg, Space.xl, Space.xxl),
          children: [
            Row(children: [
              Expanded(
                  child: Text(
                      '${rideDay(r.departureAt)} · ${rideTime(r.departureAt)}',
                      style: text.headlineSmall)),
              StatusChip(r.direction.label,
                  icon: r.direction == CommuteDirection.morning
                      ? Icons.wb_sunny_outlined
                      : Icons.nights_stay_outlined),
            ]),
            const SizedBox(height: Space.xs),
            Text(routeSummary(r), style: text.bodyMedium),
            const SizedBox(height: Space.lg),
            if (_error != null) ...[
              InlineBanner(_error!, tone: BannerTone.error),
              const SizedBox(height: Space.lg)
            ],
            if (r.state == RideState.cancelled) ...[
              InlineBanner(
                  'This ride was cancelled.${r.cancelReason == null ? '' : ' Reason: ${r.cancelReason}'}',
                  tone: BannerTone.warning),
              const SizedBox(height: Space.lg),
            ] else if (r.state == RideState.departed) ...[
              const InlineBanner('This ride has already left.',
                  tone: BannerTone.info),
              const SizedBox(height: Space.lg),
            ],
            AppCard(
              child: Row(children: [
                PersonAvatar(r.driver, size: 48),
                const SizedBox(width: Space.md),
                Expanded(
                  child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(r.isMine ? 'You are driving' : r.driver.name,
                            style: text.titleMedium),
                        if (r.driver.designation != null)
                          Text(r.driver.designation!, style: text.bodySmall),
                        if (r.driver.ratingAverage != null)
                          Text(
                              '${r.driver.ratingAverage!.toStringAsFixed(1)} ★ from ${r.driver.ratingCount} riders',
                              style: text.bodySmall),
                      ]),
                ),
              ]),
            ),
            const SizedBox(height: Space.md),
            if (r.vehicle != null)
              AppCard(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(children: [
                        Icon(
                            bike
                                ? Icons.two_wheeler
                                : Icons.directions_car_outlined,
                            color: c.accent),
                        const SizedBox(width: Space.md),
                        Expanded(
                            child:
                                Text(r.vehicle!.title, style: text.titleSmall)),
                      ]),
                      const SizedBox(height: Space.xs),
                      Text('Plate ${r.vehicle!.registrationMasked}',
                          style: text.bodySmall),
                      const SizedBox(height: Space.sm),
                      verificationChip(r.vehicle!.verification,
                          company: company),
                    ]),
              ),
            const SizedBox(height: Space.md),
            AppCard(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(children: [
                      const Icon(Icons.event_seat_outlined, size: 18),
                      const SizedBox(width: Space.sm),
                      Text(
                          '${r.seatsAvailable} of ${r.seatsOffered} seats free',
                          style: text.titleSmall),
                    ]),
                    if (r.suggestedContribution != null) ...[
                      const SizedBox(height: Space.sm),
                      Text(
                        'Suggested share of running costs: about ₹${r.suggestedContribution} per rider. '
                        'CommuteX does not collect or move any money; settle between yourselves.',
                        style: text.bodySmall,
                      ),
                    ],
                    if (r.notes != null) ...[
                      const SizedBox(height: Space.sm),
                      Text('“${r.notes}”', style: text.bodyMedium)
                    ],
                  ]),
            ),
            const SizedBox(height: Space.xl),
            if (r.isMine)
              ..._driverSection(r, repo)
            else
              ..._riderSection(r, repo, holding, canAsk, zoneId),
            if (r.ratingsOpen(DateTime.now()) &&
                r.ratablePeople.isNotEmpty) ...[
              const SizedBox(height: Space.xl),
              RatePanel(
                  ride: r, onRated: () => refreshRideLists(ref, rideId: r.id)),
            ],
            if (r.state != RideState.cancelled &&
                r.ratablePeople.isNotEmpty) ...[
              const SizedBox(height: Space.xl),
              LiveLocationSection(ride: r),
            ],
            if (peopleToReportOn(r).isNotEmpty) ...[
              const SizedBox(height: Space.xl),
              RideSafetySection(ride: r),
            ],
          ],
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Ride')),
      body: SafeArea(
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: ride.when(
              loading: () =>
                  ListView(padding: const EdgeInsets.all(Space.xl), children: [
                Skeleton.card(height: 140),
                const SizedBox(height: Space.md),
                Skeleton.card(height: 100)
              ]),
              error: (e, _) => ErrorState(
                title: e is ApiException && e.statusCode == 404
                    ? 'Ride not found'
                    : 'Something went wrong',
                message:
                    e is ApiException ? e.message : 'Could not load this ride.',
                onRetry: () => ref.invalidate(rideProvider(widget.rideId)),
              ),
              data: body,
            ),
          ),
        ),
      ),
    );
  }

  List<Widget> _riderSection(
      Ride r, RideRepository repo, bool holding, bool canAsk, String? zoneId) {
    final booking = r.myBooking;
    return [
      if (booking != null && holding) ...[
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          runSpacing: Space.xs,
          children: [
            const Text('Your seat'),
            bookingChip(booking.status),
          ],
        ),
        const SizedBox(height: Space.sm),
        Text(
          booking.status == BookingStatus.confirmed
              ? 'You are confirmed, ${r.direction == CommuteDirection.morning ? 'picked up' : 'dropped off'} at ${booking.zone.name}.'
              : 'You asked to be ${r.direction == CommuteDirection.morning ? 'picked up' : 'dropped off'} at ${booking.zone.name}. The driver will answer soon.',
          style: Theme.of(context).textTheme.bodySmall,
        ),
        const SizedBox(height: Space.lg),
        if (r.isOpen)
          AppButton(
            key: const Key('cancel-booking'),
            label: booking.status == BookingStatus.confirmed
                ? 'Give up my seat'
                : 'Withdraw my request',
            kind: AppButtonKind.secondary,
            loading: _busy,
            onPressed: () async {
              if (await _confirm(
                booking.status == BookingStatus.confirmed
                    ? 'Give up your seat?'
                    : 'Withdraw your request?',
                'The driver will be told.',
                booking.status == BookingStatus.confirmed
                    ? 'Give up seat'
                    : 'Withdraw',
              )) {
                await _act(() => repo.cancelBooking(booking.id),
                    done: 'Done. The driver has been told.');
              }
            },
          ),
      ] else if (booking != null &&
          booking.status == BookingStatus.declined) ...[
        const InlineBanner(
            'The driver declined your request. Try another ride.',
            tone: BannerTone.info),
      ],
      if (canAsk) ...[
        Text(
            r.direction == CommuteDirection.morning
                ? 'Where should they pick you up?'
                : 'Where should they drop you?',
            style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: Space.sm),
        Wrap(
          spacing: Space.sm,
          runSpacing: Space.sm,
          children: [
            for (final a in r.areas)
              ChoiceChip(
                key: Key('area-${a.id}'),
                label: Text(a.name),
                selected: zoneId == a.id,
                onSelected: (_) => setState(() => _zoneId = a.id),
              ),
          ],
        ),
        const SizedBox(height: Space.lg),
        AppButton(
          key: const Key('ask-seat'),
          label: 'Ask for a seat',
          icon: Icons.event_seat_outlined,
          loading: _busy,
          onPressed: zoneId == null
              ? null
              : () => _act(() async => repo.requestSeat(r.id, zoneId),
                  done: 'Request sent. The driver will answer soon.'),
        ),
        const SizedBox(height: Space.sm),
        Text(
            'Only coworkers from your company see this ride. Your phone number is not shared.',
            style: Theme.of(context).textTheme.bodySmall),
      ] else if (!holding && r.isOpen && r.isFull)
        const InlineBanner('This ride is full.', tone: BannerTone.info),
    ];
  }

  List<Widget> _driverSection(Ride r, RideRepository repo) {
    final text = Theme.of(context).textTheme;
    final pending = r.pendingRequests;
    final confirmed = r.confirmedRiders;
    Widget person(Booking b, {Widget? trailing}) => Padding(
          padding: const EdgeInsets.only(bottom: Space.sm),
          child: AppCard(
            child: Row(children: [
              PersonAvatar(b.passenger, size: 40),
              const SizedBox(width: Space.md),
              Expanded(
                child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(b.passenger.name, style: text.titleSmall),
                      Text(
                          '${r.direction == CommuteDirection.morning ? 'Pickup' : 'Drop-off'}: ${b.zone.name}',
                          style: text.bodySmall),
                    ]),
              ),
              if (trailing != null) trailing,
            ]),
          ),
        );

    return [
      if (r.isOpen) ...[
        SectionHeader(pending.isEmpty
            ? 'Requests'
            : 'Waiting for your answer (${pending.length})'),
        if (pending.isEmpty && confirmed.isEmpty)
          Text('Nobody has asked for a seat yet.', style: text.bodySmall),
        for (final b in pending)
          Padding(
            padding: const EdgeInsets.only(bottom: Space.sm),
            child: AppCard(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(children: [
                      PersonAvatar(b.passenger, size: 40),
                      const SizedBox(width: Space.md),
                      Expanded(
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(b.passenger.name, style: text.titleSmall),
                              Text(
                                  '${r.direction == CommuteDirection.morning ? 'Pickup' : 'Drop-off'}: ${b.zone.name}',
                                  style: text.bodySmall),
                            ]),
                      ),
                    ]),
                    const SizedBox(height: Space.md),
                    Row(children: [
                      Expanded(
                        child: AppButton(
                          key: Key('decline-${b.id}'),
                          label: 'Decline',
                          kind: AppButtonKind.secondary,
                          onPressed: _busy
                              ? null
                              : () => _act(
                                  () async => repo.respond(b.id, accept: false),
                                  done: 'Declined.'),
                        ),
                      ),
                      const SizedBox(width: Space.md),
                      Expanded(
                        child: AppButton(
                          key: Key('accept-${b.id}'),
                          label: 'Accept',
                          onPressed: _busy || r.isFull
                              ? null
                              : () => _act(
                                  () async => repo.respond(b.id, accept: true),
                                  done: 'Seat confirmed.'),
                        ),
                      ),
                    ]),
                  ]),
            ),
          ),
        if (confirmed.isNotEmpty) ...[
          const SizedBox(height: Space.md),
          const SectionHeader('Riding with you'),
          for (final b in confirmed) person(b, trailing: bookingChip(b.status)),
        ],
        const SizedBox(height: Space.xl),
        AppButton(
          key: const Key('cancel-ride'),
          label: 'Cancel this ride',
          kind: AppButtonKind.danger,
          loading: _busy,
          onPressed: () => _cancelRide(r),
        ),
      ] else if (confirmed.isNotEmpty) ...[
        const SectionHeader('Riders'),
        for (final b in confirmed) person(b),
      ],
    ];
  }
}

/// Asks whether to cancel a ride, with an optional reason for the riders. Owns its text controller so it
/// is disposed only after the dialog has finished closing. Pops the reason, or null to keep the ride.
class _CancelRideDialog extends StatefulWidget {
  const _CancelRideDialog({required this.hasRiders});

  final bool hasRiders;

  @override
  State<_CancelRideDialog> createState() => _CancelRideDialogState();
}

class _CancelRideDialogState extends State<_CancelRideDialog> {
  final _reason = TextEditingController();

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Cancel this ride?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(widget.hasRiders
                ? 'Everyone with a seat will be told, so they can find another ride.'
                : 'Coworkers who asked for a seat will be told.'),
            const SizedBox(height: Space.md),
            TextField(
              key: const Key('cancel-reason'),
              controller: _reason,
              maxLength: 140,
              decoration: const InputDecoration(labelText: 'Reason (optional)'),
            ),
          ],
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Keep ride')),
          TextButton(
            key: const Key('confirm-yes'),
            onPressed: () => Navigator.pop(context, _reason.text),
            child: const Text('Cancel ride'),
          ),
        ],
      );
}
