import '../../commute/domain/commute.dart';

/// A weekly ride: the server opens the coming rides itself, up to two weeks ahead.
class Schedule {
  const Schedule({
    required this.id,
    required this.direction,
    required this.timeMinutes,
    required this.weekdays,
    required this.seats,
    required this.officeName,
    required this.areaNames,
    required this.active,
    required this.skipDates,
    this.ridesCreated,
  });

  factory Schedule.fromJson(Map<String, dynamic> j) {
    final time = (j['time'] as String).split(':');
    return Schedule(
      id: j['id'] as String,
      direction: CommuteDirection.parse(j['direction'] as String),
      timeMinutes: int.parse(time[0]) * 60 + int.parse(time[1]),
      weekdays: [for (final d in j['weekdays'] as List) d as int],
      seats: j['seats'] as int,
      officeName: (j['office'] as Map)['name'] as String,
      areaNames: [
        for (final a in j['areas'] as List) (a as Map)['name'] as String
      ],
      active: j['active'] as bool,
      skipDates: [
        for (final d in (j['skipDates'] as List? ?? const [])) d as String
      ],
      ridesCreated: j['ridesCreated'] as int?,
    );
  }

  final String id;
  final CommuteDirection direction;

  /// Minutes after midnight, India time.
  final int timeMinutes;
  final List<int> weekdays;
  final int seats;
  final String officeName;
  final List<String> areaNames;
  final bool active;

  /// "YYYY-MM-DD" days the driver is not going.
  final List<String> skipDates;

  /// Only on the answer to creating or resuming: how many rides it just opened.
  final int? ridesCreated;
}

class ScheduleDraft {
  const ScheduleDraft({
    required this.direction,
    required this.officeId,
    required this.vehicleId,
    required this.timeMinutes,
    required this.weekdays,
    required this.seats,
    required this.zoneIds,
    this.notes,
  });

  final CommuteDirection direction;
  final String officeId;
  final String vehicleId;
  final int timeMinutes;
  final List<int> weekdays;
  final int seats;
  final List<String> zoneIds;
  final String? notes;

  Map<String, dynamic> toJson() => {
        'direction': direction.api,
        'officeId': officeId,
        'vehicleId': vehicleId,
        'time':
            '${(timeMinutes ~/ 60).toString().padLeft(2, '0')}:${(timeMinutes % 60).toString().padLeft(2, '0')}',
        'weekdays': ({...weekdays}.toList()..sort()),
        'seats': seats,
        'zoneIds': zoneIds,
        if (notes != null && notes!.trim().isNotEmpty) 'notes': notes!.trim(),
      };
}
