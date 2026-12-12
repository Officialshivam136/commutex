import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/presentation/session_controller.dart';
import '../../commute/domain/commute.dart';
import '../../profile/domain/app_user.dart';
import '../../schedules/presentation/weekly_rides_section.dart';
import '../domain/ride.dart';
import 'ride_providers.dart';
import 'ride_widgets.dart';

String _rideRoute(String id) =>
    Uri(path: Routes.ride, queryParameters: {'id': id}).toString();

String _message(Object e) =>
    e is ApiException ? e.message : 'Could not load rides.';

/// Find a ride, see my trips, and manage the rides I offer.
class RidesScreen extends ConsumerWidget {
  const RidesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionControllerProvider);
    final mode =
        session is SessionSignedIn ? session.user.profile.commuteMode : null;
    final drives = mode == CommuteMode.driver || mode == CommuteMode.both;

    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Rides'),
          bottom: const TabBar(tabs: [
            Tab(text: 'Find'),
            Tab(text: 'My trips'),
            Tab(text: 'I drive')
          ]),
        ),
        floatingActionButton: drives
            ? FloatingActionButton.extended(
                key: const Key('offer-ride'),
                onPressed: () => context.push(Routes.rideOffer),
                icon: const Icon(Icons.add),
                label: const Text('Offer a ride'),
              )
            : null,
        body: const SafeArea(
          child: TabBarView(children: [_FindTab(), _TripsTab(), _OfferedTab()]),
        ),
      ),
    );
  }
}

class _FindTab extends ConsumerWidget {
  const _FindTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final recommended = ref.watch(recommendedRidesProvider);
    final open = ref.watch(openRidesProvider);
    final direction = ref.watch(findDirectionProvider);

    Future<void> refresh() async {
      ref
        ..invalidate(recommendedRidesProvider)
        ..invalidate(openRidesProvider);
      await ref.read(openRidesProvider.future);
    }

    final suggested = recommended.valueOrNull ?? const <Ride>[];
    final suggestedIds = {for (final r in suggested) r.id};
    final others = [
      for (final r in open.valueOrNull ?? const <Ride>[])
        if (!suggestedIds.contains(r.id)) r
    ];

    return RideListBody(
      onRefresh: refresh,
      children: [
        Wrap(
          spacing: Space.sm,
          children: [
            ChoiceChip(
              key: const Key('find-all'),
              label: const Text('Any time'),
              selected: direction == null,
              onSelected: (_) =>
                  ref.read(findDirectionProvider.notifier).state = null,
            ),
            for (final d in CommuteDirection.values)
              ChoiceChip(
                key: Key('find-${d.api}'),
                label: Text(d.label),
                selected: direction == d,
                onSelected: (_) =>
                    ref.read(findDirectionProvider.notifier).state = d,
              ),
          ],
        ),
        const SizedBox(height: Space.lg),
        if (open.isLoading && !open.hasValue) ...[
          for (var i = 0; i < 3; i++) ...[
            Skeleton.card(height: 110),
            const SizedBox(height: Space.md)
          ],
        ] else if (open.hasError && !open.hasValue)
          ErrorState(message: _message(open.error!), onRetry: refresh)
        else ...[
          if (suggested.isNotEmpty && direction == null) ...[
            const SectionHeader('Suited to your commute'),
            for (final r in suggested) ...[
              RideCard(ride: r, onTap: () => context.push(_rideRoute(r.id))),
              const SizedBox(height: Space.md),
            ],
            const SizedBox(height: Space.sm),
          ],
          if (others.isNotEmpty) ...[
            SectionHeader(suggested.isNotEmpty && direction == null
                ? 'More rides'
                : 'Open rides'),
            for (final r in others) ...[
              RideCard(ride: r, onTap: () => context.push(_rideRoute(r.id))),
              const SizedBox(height: Space.md),
            ],
          ],
          if (suggested.isEmpty && others.isEmpty)
            const EmptyState(
              icon: Icons.directions_car_outlined,
              title: 'No rides yet',
              message:
                  'Nobody has offered a ride that fits right now. Set up your commute and check back, or offer one yourself.',
            ),
        ],
      ],
    );
  }
}

class _TripsTab extends ConsumerWidget {
  const _TripsTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final trips = ref.watch(myTripsProvider);
    final past = ref.watch(tripsScopeProvider) == TripScope.past;
    Future<void> refresh() async {
      ref.invalidate(myTripsProvider);
      await ref.read(myTripsProvider.future);
    }

    return RideListBody(
      onRefresh: refresh,
      children: [
        _ScopeChips(provider: tripsScopeProvider, keyPrefix: 'trips'),
        const SizedBox(height: Space.lg),
        trips.when(
          loading: () => Column(children: [
            for (var i = 0; i < 2; i++) ...[
              Skeleton.card(height: 110),
              const SizedBox(height: Space.md)
            ]
          ]),
          error: (e, _) => ErrorState(message: _message(e), onRetry: refresh),
          data: (list) => list.isEmpty
              ? EmptyState(
                  icon: Icons.event_seat_outlined,
                  title: past ? 'No past trips' : 'No trips yet',
                  message: past
                      ? 'Rides you have been on show up here, so you can rate the driver.'
                      : 'Rides you ask a seat on appear here, with the driver’s answer.',
                )
              : Column(
                  children: [
                    for (final t in list) ...[
                      RideCard(
                          ride: t.ride,
                          booking: t.booking,
                          onTap: () => context.push(_rideRoute(t.ride.id))),
                      const SizedBox(height: Space.md),
                    ],
                  ],
                ),
        ),
      ],
    );
  }
}

class _OfferedTab extends ConsumerWidget {
  const _OfferedTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final rides = ref.watch(myOfferedRidesProvider);
    final past = ref.watch(offeredScopeProvider) == TripScope.past;
    Future<void> refresh() async {
      ref.invalidate(myOfferedRidesProvider);
      await ref.read(myOfferedRidesProvider.future);
    }

    return RideListBody(
      onRefresh: refresh,
      children: [
        _ScopeChips(provider: offeredScopeProvider, keyPrefix: 'offered'),
        const SizedBox(height: Space.lg),
        if (!past) const WeeklyRidesSection(),
        rides.when(
          loading: () => Column(children: [
            for (var i = 0; i < 2; i++) ...[
              Skeleton.card(height: 110),
              const SizedBox(height: Space.md)
            ]
          ]),
          error: (e, _) => ErrorState(message: _message(e), onRetry: refresh),
          data: (list) => list.isEmpty && past
              ? const EmptyState(
                  icon: Icons.history,
                  title: 'No past rides',
                  message:
                      'Rides you have driven show up here, so you can rate your riders.',
                )
              : list.isEmpty
                  ? EmptyState(
                      icon: Icons.add_road,
                      title: 'You are not offering a ride',
                      message:
                          'Drive in to the office? Offer your seats and coworkers on your route can ask to join.',
                      actionLabel: 'Offer a ride',
                      onAction: () => context.push(Routes.rideOffer),
                    )
                  : Column(
                      children: [
                        for (final r in list) ...[
                          RideCard(
                              ride: r,
                              onTap: () => context.push(_rideRoute(r.id))),
                          const SizedBox(height: Space.md),
                        ],
                      ],
                    ),
        ),
      ],
    );
  }
}

/// Upcoming / Past toggle for a list of rides.
class _ScopeChips extends ConsumerWidget {
  const _ScopeChips({required this.provider, required this.keyPrefix});

  final AutoDisposeStateProvider<TripScope> provider;
  final String keyPrefix;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final scope = ref.watch(provider);
    return Wrap(
      spacing: Space.sm,
      children: [
        for (final (value, label) in [
          (TripScope.upcoming, 'Upcoming'),
          (TripScope.past, 'Past')
        ])
          ChoiceChip(
            key: Key('$keyPrefix-${value.api}'),
            label: Text(label),
            selected: scope == value,
            onSelected: (_) => ref.read(provider.notifier).state = value,
          ),
      ],
    );
  }
}
