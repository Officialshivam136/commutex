/// What a report is about. The server's names, with the words people see.
enum ReportCategory {
  safety('SAFETY', 'I felt unsafe'),
  unsafeDriving('UNSAFE_DRIVING', 'Unsafe driving'),
  harassment('HARASSMENT', 'Harassment or inappropriate behaviour'),
  noShow('NO_SHOW', 'Didn’t turn up'),
  other('OTHER', 'Something else');

  const ReportCategory(this.api, this.label);
  final String api;
  final String label;

  static ReportCategory parse(String? v) => ReportCategory.values
      .firstWhere((e) => e.api == v, orElse: () => ReportCategory.other);
}

enum ReportStatus {
  open('OPEN', 'Sent'),
  inReview('IN_REVIEW', 'Being reviewed'),
  resolved('RESOLVED', 'Resolved');

  const ReportStatus(this.api, this.label);
  final String api;
  final String label;

  static ReportStatus parse(String? v) => ReportStatus.values
      .firstWhere((e) => e.api == v, orElse: () => ReportStatus.open);
}

/// A report the viewer sent. Only company admins see who it was about.
class MyReport {
  const MyReport(
      {required this.id,
      required this.category,
      required this.details,
      required this.status,
      required this.createdAt,
      this.resolutionNote});

  final String id;
  final ReportCategory category;
  final String details;
  final ReportStatus status;

  /// What the company said it did about it, once resolved.
  final String? resolutionNote;
  final DateTime createdAt;

  factory MyReport.fromJson(Map<String, dynamic> j) => MyReport(
        id: j['id'] as String,
        category: ReportCategory.parse(j['category'] as String?),
        details: j['details'] as String? ?? '',
        status: ReportStatus.parse(j['status'] as String?),
        resolutionNote: j['resolutionNote'] as String?,
        createdAt: DateTime.parse(j['createdAt'] as String),
      );
}

class BlockedPerson {
  const BlockedPerson(
      {required this.userId, required this.name, required this.since});

  final String userId;
  final String name;
  final DateTime since;

  factory BlockedPerson.fromJson(Map<String, dynamic> j) => BlockedPerson(
        userId: j['userId'] as String,
        name: j['name'] as String? ?? 'Coworker',
        since: DateTime.parse(j['since'] as String),
      );
}

/// A report to send. Reports go to the company's admins, never to the person.
class ReportDraft {
  const ReportDraft(
      {required this.category,
      required this.details,
      this.subjectUserId,
      this.rideId});

  final ReportCategory category;
  final String details;
  final String? subjectUserId;
  final String? rideId;

  /// The server asks for at least this many characters, so people say what happened.
  static const minDetails = 10;
  static const maxDetails = 1000;

  Map<String, dynamic> toJson() => {
        'category': category.api,
        'details': details.trim(),
        'subjectUserId': subjectUserId,
        'rideId': rideId,
      };
}
