import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../commute/domain/commute.dart';
import '../data/ride_repository_impl.dart';
import '../domain/ride.dart';
import '../domain/ride_repository.dart';

final rideRepositoryProvider = Provider<RideRepository>(
  (ref) => RideRepositoryImpl(ref.watch(apiClientProvider)),
);

/// Which direction the Find tab shows; null means both.
final findDirectionProvider =
    StateProvider.autoDispose<CommuteDirection?>((ref) => null);

/// Rides suited to my commute.
final recommendedRidesProvider = FutureProvider.autoDispose<List<Ride>>(
  (ref) => ref.watch(rideRepositoryProvider).recommended(),
);

/// All open rides, for the chosen direction.
final openRidesProvider = FutureProvider.autoDispose<List<Ride>>(
  (ref) => ref
      .watch(rideRepositoryProvider)
      .find(direction: ref.watch(findDirectionProvider)),
);

/// Whether My trips shows upcoming or past trips.
final tripsScopeProvider =
    StateProvider.autoDispose<TripScope>((ref) => TripScope.upcoming);

/// Whether "I drive" shows upcoming or past rides.
final offeredScopeProvider =
    StateProvider.autoDispose<TripScope>((ref) => TripScope.upcoming);

final myTripsProvider = FutureProvider.autoDispose<List<Trip>>(
  (ref) =>
      ref.watch(rideRepositoryProvider).trips(ref.watch(tripsScopeProvider)),
);

final myOfferedRidesProvider = FutureProvider.autoDispose<List<Ride>>(
  (ref) =>
      ref.watch(rideRepositoryProvider).mine(ref.watch(offeredScopeProvider)),
);

final rideProvider = FutureProvider.autoDispose.family<Ride, String>(
  (ref, id) => ref.watch(rideRepositoryProvider).get(id),
);

/// Refreshes every list that can change when a ride or a booking changes.
void refreshRideLists(WidgetRef ref, {String? rideId}) {
  ref
    ..invalidate(recommendedRidesProvider)
    ..invalidate(openRidesProvider)
    ..invalidate(myTripsProvider)
    ..invalidate(myOfferedRidesProvider);
  if (rideId != null) ref.invalidate(rideProvider(rideId));
}
