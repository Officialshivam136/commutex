import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../rides/presentation/ride_providers.dart';
import '../data/schedule_repository_impl.dart';
import '../domain/schedule.dart';
import '../domain/schedule_repository.dart';

final scheduleRepositoryProvider = Provider<ScheduleRepository>(
  (ref) => ScheduleRepositoryImpl(ref.watch(apiClientProvider)),
);

final schedulesProvider = FutureProvider.autoDispose<List<Schedule>>(
  (ref) => ref.watch(scheduleRepositoryProvider).list(),
);

/// A weekly ride creates, pauses or cancels real rides, so the ride lists need a refresh too.
void refreshSchedules(WidgetRef ref) {
  ref.invalidate(schedulesProvider);
  refreshRideLists(ref);
}
