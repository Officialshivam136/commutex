import 'safety.dart';

/// Reports and blocking. Every method throws `ApiException` on failure.
abstract class SafetyRepository {
  /// Sends a report to the company's admins.
  Future<void> report(ReportDraft draft);

  /// The reports the viewer has sent, newest first.
  Future<List<MyReport>> myReports();

  Future<List<BlockedPerson>> blocked();

  /// Blocks someone: neither sees the other's rides, and any seat between them is cancelled. They are not told.
  Future<void> block(String userId);

  Future<void> unblock(String userId);
}
