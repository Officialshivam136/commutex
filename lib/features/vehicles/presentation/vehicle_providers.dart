import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../data/vehicle_repository_impl.dart';
import '../domain/vehicle.dart';
import '../domain/vehicle_repository.dart';

final vehicleRepositoryProvider = Provider<VehicleRepository>(
  (ref) => VehicleRepositoryImpl(ref.watch(apiClientProvider)),
);

/// My vehicles. Invalidate after any change.
final vehiclesProvider = FutureProvider.autoDispose<List<Vehicle>>(
  (ref) => ref.watch(vehicleRepositoryProvider).list(),
);
