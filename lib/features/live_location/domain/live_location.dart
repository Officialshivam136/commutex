/// Where someone on the same ride last shared their position.
class SharedLocation {
  const SharedLocation(
      {required this.userId,
      required this.name,
      required this.lat,
      required this.lng,
      required this.updatedAt,
      this.accuracyM});

  factory SharedLocation.fromJson(Map<String, dynamic> j) => SharedLocation(
        userId: j['userId'] as String,
        name: j['name'] as String,
        lat: (j['lat'] as num).toDouble(),
        lng: (j['lng'] as num).toDouble(),
        accuracyM: (j['accuracyM'] as num?)?.toDouble(),
        updatedAt: DateTime.parse(j['updatedAt'] as String),
      );

  final String userId;
  final String name;
  final double lat;
  final double lng;
  final double? accuracyM;
  final DateTime updatedAt;
}

/// A position from the phone's GPS.
class GeoFix {
  const GeoFix({required this.lat, required this.lng, this.accuracyM});
  final double lat;
  final double lng;
  final double? accuracyM;
}

/// Sharing is possible from 30 minutes before departure until 3 hours after (the server enforces the same window).
const shareBefore = Duration(minutes: 30);
const shareAfter = Duration(hours: 3);

bool inShareWindow(DateTime departureAt, DateTime now) =>
    !now.isBefore(departureAt.subtract(shareBefore)) &&
    !now.isAfter(departureAt.add(shareAfter));
