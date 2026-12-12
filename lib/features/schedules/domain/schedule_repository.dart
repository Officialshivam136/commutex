import 'schedule.dart';

/// Weekly rides. Every method throws `ApiException` on failure.
abstract class ScheduleRepository {
  Future<List<Schedule>> list();
  Future<Schedule> create(ScheduleDraft draft);

  /// Pauses or resumes. Resuming opens the coming rides again.
  Future<Schedule> setActive(String id, {required bool active});

  /// "I'm not going on [date]" (YYYY-MM-DD). Cancels that day's ride and tells anyone with a seat.
  Future<Schedule> skip(String id, String date);

  /// Stops the weekly ride and cancels its coming rides.
  Future<void> remove(String id);
}
