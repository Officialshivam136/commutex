import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/safety/domain/safety.dart';
import 'package:commutex/features/safety/domain/safety_repository.dart';

Map<String, dynamic> reportJson({
  String id = 'rep-1',
  String category = 'UNSAFE_DRIVING',
  String details = 'Drove through a red light with riders on board.',
  String status = 'OPEN',
  String? resolutionNote,
}) =>
    {
      'id': id,
      'category': category,
      'details': details,
      'status': status,
      'resolutionNote': resolutionNote,
      'createdAt': '2030-01-15T05:00:00.000Z'
    };

Map<String, dynamic> blockedJson(
        {String userId = 'user-7', String name = 'Vikram Rao'}) =>
    {'userId': userId, 'name': name, 'since': '2030-01-10T05:00:00.000Z'};

/// A scripted safety API. Sent reports and blocks are kept, as the server would.
class FakeSafetyRepository implements SafetyRepository {
  FakeSafetyRepository(
      {List<Map<String, dynamic>>? reports,
      List<Map<String, dynamic>>? blocked})
      : reports = [...?reports],
        blockedJson = [...?blocked];

  final List<Map<String, dynamic>> reports;
  final List<Map<String, dynamic>> blockedJson;
  final calls = <String>[];
  final sent = <ReportDraft>[];
  ApiException? error;
  ApiException? actionError;

  void _maybeFail() {
    if (actionError != null) throw actionError!;
  }

  @override
  Future<void> report(ReportDraft draft) async {
    calls.add('report');
    _maybeFail();
    sent.add(draft);
    reports.insert(
        0,
        reportJson(
            id: 'rep-${sent.length}',
            category: draft.category.api,
            details: draft.details.trim()));
  }

  @override
  Future<List<MyReport>> myReports() async {
    calls.add('myReports');
    if (error != null) throw error!;
    return [for (final r in reports) MyReport.fromJson(r)];
  }

  @override
  Future<List<BlockedPerson>> blocked() async {
    calls.add('blocked');
    if (error != null) throw error!;
    return [for (final b in blockedJson) BlockedPerson.fromJson(b)];
  }

  @override
  Future<void> block(String userId) async {
    calls.add('block:$userId');
    _maybeFail();
    blockedJson.add(blockedJsonFor(userId));
  }

  Map<String, dynamic> blockedJsonFor(String userId) => {
        'userId': userId,
        'name': 'Blocked person',
        'since': '2030-01-15T05:00:00.000Z'
      };

  @override
  Future<void> unblock(String userId) async {
    calls.add('unblock:$userId');
    _maybeFail();
    blockedJson.removeWhere((b) => b['userId'] == userId);
  }
}
