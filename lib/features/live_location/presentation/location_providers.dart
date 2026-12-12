import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../data/location_repository_impl.dart';
import '../domain/live_location.dart';
import '../domain/location_repository.dart';

final locationRepositoryProvider = Provider<LocationRepository>(
  (ref) => LocationRepositoryImpl(ref.watch(apiClientProvider)),
);

final locationSourceProvider =
    Provider<LocationSource>((ref) => GeolocatorSource());

final othersLocationsProvider =
    FutureProvider.autoDispose.family<List<SharedLocation>, String>(
  (ref, rideId) => ref.watch(locationRepositoryProvider).others(rideId),
);
