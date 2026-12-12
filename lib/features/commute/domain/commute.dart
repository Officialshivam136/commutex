enum CommuteDirection {
  morning('MORNING', 'Morning', 'Home to office'),
  evening('EVENING', 'Evening', 'Office to home');

  const CommuteDirection(this.api, this.label, this.subtitle);
  final String api;
  final String label;
  final String subtitle;

  static CommuteDirection parse(String? v) => CommuteDirection.values
      .firstWhere((e) => e.api == v, orElse: () => CommuteDirection.morning);
}

enum VehiclePreference {
  any('ANY', 'Any'),
  car('CAR', 'Car'),
  twoWheeler('TWO_WHEELER', 'Bike');

  const VehiclePreference(this.api, this.label);
  final String api;
  final String label;

  static VehiclePreference parse(String? v) => VehiclePreference.values
      .firstWhere((e) => e.api == v, orElse: () => VehiclePreference.any);
}

/// Minutes after midnight (Asia/Kolkata) from the server's "HH:mm".
int parseClock(String hhmm) {
  final parts = hhmm.split(':');
  return int.parse(parts[0]) * 60 + int.parse(parts[1]);
}

/// "HH:mm" for the API.
String clockToApi(int minutes) =>
    '${(minutes ~/ 60).toString().padLeft(2, '0')}:${(minutes % 60).toString().padLeft(2, '0')}';

class CommutePreference {
  const CommutePreference({
    required this.direction,
    required this.officeId,
    required this.officeName,
    required this.zoneId,
    required this.zoneName,
    required this.startMin,
    required this.endMin,
    required this.weekdays,
    required this.vehiclePreference,
    required this.maxDetourMin,
    required this.paused,
    this.approxDistanceKm,
  });

  final CommuteDirection direction;
  final String officeId;
  final String officeName;
  final String zoneId;
  final String zoneName;

  /// Departure window from the start point, in minutes after midnight.
  final int startMin;
  final int endMin;

  /// ISO weekdays: 1 = Monday ... 7 = Sunday.
  final List<int> weekdays;
  final VehiclePreference vehiclePreference;
  final int maxDetourMin;
  final bool paused;

  /// Straight-line distance between the area and the office, from the server. An estimate.
  final double? approxDistanceKm;

  factory CommutePreference.fromJson(Map<String, dynamic> j) {
    final office = Map<String, dynamic>.from(j['office'] as Map);
    final zone = Map<String, dynamic>.from(j['zone'] as Map);
    return CommutePreference(
      direction: CommuteDirection.parse(j['direction'] as String?),
      officeId: office['id'] as String,
      officeName: office['name'] as String,
      zoneId: zone['id'] as String,
      zoneName: zone['name'] as String,
      startMin: (j['startMin'] as num).toInt(),
      endMin: (j['endMin'] as num).toInt(),
      weekdays: [for (final d in j['weekdays'] as List) (d as num).toInt()],
      vehiclePreference:
          VehiclePreference.parse(j['vehiclePreference'] as String?),
      maxDetourMin: (j['maxDetourMin'] as num).toInt(),
      paused: j['paused'] as bool? ?? false,
      approxDistanceKm: (j['approxDistanceKm'] as num?)?.toDouble(),
    );
  }
}

/// A new commute (one per direction).
class CommuteDraft {
  const CommuteDraft({
    required this.direction,
    required this.officeId,
    required this.zoneId,
    required this.startMin,
    required this.endMin,
    required this.weekdays,
    this.vehiclePreference = VehiclePreference.any,
    this.maxDetourMin = 10,
  });

  final CommuteDirection direction;
  final String officeId;
  final String zoneId;
  final int startMin;
  final int endMin;
  final List<int> weekdays;
  final VehiclePreference vehiclePreference;
  final int maxDetourMin;

  Map<String, dynamic> toJson() => {
        'officeId': officeId,
        'zoneId': zoneId,
        'startMin': startMin,
        'endMin': endMin,
        'weekdays': weekdays,
        'vehiclePreference': vehiclePreference.api,
        'maxDetourMin': maxDetourMin,
      };
}
