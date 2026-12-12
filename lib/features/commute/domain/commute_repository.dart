import 'commute.dart';

/// The signed-in user's own morning and evening commute. Every method throws `ApiException` on failure.
abstract class CommuteRepository {
  Future<List<CommutePreference>> list();

  /// Creates or replaces the commute for [CommuteDraft.direction] (one per direction).
  Future<CommutePreference> save(CommuteDraft draft);

  Future<CommutePreference> setPaused(CommuteDirection direction, bool paused);
  Future<void> delete(CommuteDirection direction);
}
