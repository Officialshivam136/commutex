import '../../commute/domain/commute.dart';
import '../../commute/domain/commute_format.dart';
import '../../vehicles/domain/vehicle.dart';

/// India has no daylight saving, so a fixed offset is exact. Everything is shown in India time,
/// whatever the phone's time zone says.
const _istOffset = Duration(hours: 5, minutes: 30);

const _months = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
];

/// The wall-clock reading in India of [instant], as a UTC-flagged DateTime (read only year..minute).
DateTime inIndia(DateTime instant) => instant.toUtc().add(_istOffset);

/// "YYYY-MM-DD" of the India calendar day of [instant].
String istDateOf(DateTime instant) {
  final d = inIndia(instant);
  return '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
}

/// The instant at [minutesAfterMidnight] on the India calendar day [year]-[month]-[day].
DateTime istInstant(int year, int month, int day, int minutesAfterMidnight) =>
    DateTime.utc(year, month, day, minutesAfterMidnight ~/ 60,
            minutesAfterMidnight % 60)
        .subtract(_istOffset);

/// "8:30 AM" in India time.
String rideTime(DateTime instant) {
  final d = inIndia(instant);
  return formatClock(d.hour * 60 + d.minute);
}

/// "Today", "Tomorrow", or "Mon, 24 Nov" (India calendar days).
String rideDay(DateTime instant, {DateTime? now}) {
  final today = istDateOf(now ?? DateTime.now());
  final date = istDateOf(instant);
  if (date == today) return 'Today';
  final tomorrow =
      istDateOf((now ?? DateTime.now()).add(const Duration(days: 1)));
  if (date == tomorrow) return 'Tomorrow';
  final d = inIndia(instant);
  return '${dayName(d.weekday)}, ${d.day} ${_months[d.month - 1]}';
}

enum RideState {
  open('OPEN'),
  departed('DEPARTED'),
  cancelled('CANCELLED');

  const RideState(this.api);
  final String api;

  static RideState parse(String? v) => RideState.values
      .firstWhere((e) => e.api == v, orElse: () => RideState.open);
}

enum BookingStatus {
  requested('REQUESTED', 'Waiting for the driver'),
  confirmed('CONFIRMED', 'Seat confirmed'),
  declined('DECLINED', 'Declined'),
  cancelled('CANCELLED', 'Cancelled');

  const BookingStatus(this.api, this.label);
  final String api;
  final String label;

  static BookingStatus parse(String? v) => BookingStatus.values
      .firstWhere((e) => e.api == v, orElse: () => BookingStatus.requested);

  /// Still holding (or waiting for) a seat.
  bool get isActive => this == requested || this == confirmed;
}

/// Someone else on a ride, as much as the server shares: a name, a role and a photo, never contact details.
class Person {
  const Person(
      {required this.id,
      required this.name,
      this.designation,
      this.photoUrl,
      this.ratingAverage,
      this.ratingCount});

  final String id;
  final String name;
  final String? designation;
  final String? photoUrl;

  /// Shown by the server only from three ratings up.
  final double? ratingAverage;
  final int? ratingCount;

  factory Person.fromJson(Map<String, dynamic> j) {
    final rating = j['rating'];
    return Person(
      id: j['id'] as String,
      name: j['name'] as String? ?? 'Coworker',
      designation: j['designation'] as String?,
      photoUrl: j['photoUrl'] as String?,
      ratingAverage:
          rating is Map ? (rating['average'] as num).toDouble() : null,
      ratingCount: rating is Map ? (rating['count'] as num).toInt() : null,
    );
  }
}

class Named {
  const Named({required this.id, required this.name});
  final String id;
  final String name;

  factory Named.fromJson(Map<String, dynamic> j) =>
      Named(id: j['id'] as String, name: j['name'] as String);
}

class RideVehicle {
  const RideVehicle(
      {required this.category,
      required this.make,
      required this.model,
      required this.registrationMasked,
      required this.verification,
      this.color});

  final VehicleCategory category;
  final String make;
  final String model;
  final String? color;

  /// The plate with its middle hidden, e.g. KA01••1234.
  final String registrationMasked;
  final VerificationStatus verification;

  String get title =>
      [if (color != null && color!.isNotEmpty) color, make, model].join(' ');

  factory RideVehicle.fromJson(Map<String, dynamic> j) => RideVehicle(
        category: VehicleCategory.parse(j['category'] as String?),
        make: j['make'] as String,
        model: j['model'] as String,
        color: j['color'] as String?,
        registrationMasked: j['registrationMasked'] as String? ?? '',
        verification: VerificationStatus.parse(j['verification'] as String?),
      );
}

class Booking {
  const Booking(
      {required this.id,
      required this.rideId,
      required this.passenger,
      required this.zone,
      required this.status});

  final String id;
  final String rideId;
  final Person passenger;
  final Named zone;
  final BookingStatus status;

  factory Booking.fromJson(Map<String, dynamic> j) => Booking(
        id: j['id'] as String,
        rideId: j['rideId'] as String,
        passenger:
            Person.fromJson(Map<String, dynamic>.from(j['passenger'] as Map)),
        zone: Named.fromJson(Map<String, dynamic>.from(j['zone'] as Map)),
        status: BookingStatus.parse(j['status'] as String?),
      );
}

/// Why a ride was suggested for the person's own commute.
class RideMatch {
  const RideMatch({required this.score, required this.reasons});
  final num score;
  final List<String> reasons;

  factory RideMatch.fromJson(Map<String, dynamic> j) =>
      RideMatch(score: j['score'] as num, reasons: [
        for (final r in (j['reasons'] as List? ?? const [])) r.toString()
      ]);
}

class Ride {
  const Ride({
    required this.id,
    required this.direction,
    required this.state,
    required this.departureAt,
    required this.seatsOffered,
    required this.seatsAvailable,
    required this.office,
    required this.areas,
    required this.driver,
    required this.isMine,
    required this.requests,
    required this.ratedIds,
    this.notes,
    this.vehicle,
    this.approxDistanceKm,
    this.suggestedContribution,
    this.myBooking,
    this.cancelReason,
    this.match,
  });

  final String id;
  final CommuteDirection direction;
  final RideState state;
  final DateTime departureAt;
  final int seatsOffered;
  final int seatsAvailable;
  final String? notes;
  final Named office;

  /// Pickup (morning) or drop-off (evening) areas the driver covers.
  final List<Named> areas;
  final Person driver;
  final RideVehicle? vehicle;
  final bool isMine;
  final double? approxDistanceKm;

  /// A suggested share of running costs per rider, in rupees. Nothing is charged through the app.
  final int? suggestedContribution;
  final Booking? myBooking;

  /// Every request on the ride, only when the viewer is the driver.
  final List<Booking> requests;
  final String? cancelReason;
  final RideMatch? match;
  final List<String> ratedIds;

  bool get isOpen => state == RideState.open;
  bool get isFull => seatsAvailable <= 0;

  /// Ratings stay open for this long after a ride leaves.
  static const ratingWindow = Duration(days: 7);

  /// The people the viewer shared this ride with: the driver for a confirmed rider, the confirmed riders for the driver.
  List<Person> get ratablePeople {
    if (isMine) return [for (final b in confirmedRiders) b.passenger];
    if (myBooking?.status == BookingStatus.confirmed) return [driver];
    return const [];
  }

  /// Of those, the ones the viewer has not rated yet.
  List<Person> get unratedPeople => [
        for (final p in ratablePeople)
          if (!ratedIds.contains(p.id)) p
      ];

  /// Ratings open once the ride has left, and close a week later. A cancelled ride cannot be rated.
  bool ratingsOpen(DateTime now) =>
      state == RideState.departed &&
      now.isBefore(departureAt.add(ratingWindow));

  /// Requests that still need the driver's answer.
  List<Booking> get pendingRequests => [
        for (final b in requests)
          if (b.status == BookingStatus.requested) b
      ];
  List<Booking> get confirmedRiders => [
        for (final b in requests)
          if (b.status == BookingStatus.confirmed) b
      ];

  factory Ride.fromJson(Map<String, dynamic> j) {
    final booking = j['myBooking'];
    final vehicle = j['vehicle'];
    final match = j['match'];
    return Ride(
      id: j['id'] as String,
      direction: CommuteDirection.parse(j['direction'] as String?),
      state: RideState.parse(j['state'] as String?),
      departureAt: DateTime.parse(j['departureAt'] as String),
      seatsOffered: (j['seatsOffered'] as num).toInt(),
      seatsAvailable: (j['seatsAvailable'] as num).toInt(),
      notes: j['notes'] as String?,
      office: Named.fromJson(Map<String, dynamic>.from(j['office'] as Map)),
      areas: [
        for (final a in j['areas'] as List)
          Named.fromJson(Map<String, dynamic>.from(a as Map))
      ],
      driver: Person.fromJson(Map<String, dynamic>.from(j['driver'] as Map)),
      vehicle: vehicle is Map
          ? RideVehicle.fromJson(Map<String, dynamic>.from(vehicle))
          : null,
      isMine: j['isMine'] as bool? ?? false,
      approxDistanceKm: (j['approxDistanceKm'] as num?)?.toDouble(),
      suggestedContribution: (j['suggestedContribution'] as num?)?.round(),
      myBooking: booking is Map
          ? Booking.fromJson(Map<String, dynamic>.from(booking))
          : null,
      requests: [
        for (final b in (j['requests'] as List? ?? const []))
          Booking.fromJson(Map<String, dynamic>.from(b as Map))
      ],
      cancelReason: j['cancelReason'] as String?,
      match: match is Map
          ? RideMatch.fromJson(Map<String, dynamic>.from(match))
          : null,
      ratedIds: [
        for (final r in (j['ratedIds'] as List? ?? const [])) r.toString()
      ],
    );
  }
}

/// A ride the viewer has a seat (or request) on.
class Trip {
  const Trip({required this.booking, required this.ride});
  final Booking booking;
  final Ride ride;

  factory Trip.fromJson(Map<String, dynamic> j) => Trip(
        booking:
            Booking.fromJson(Map<String, dynamic>.from(j['booking'] as Map)),
        ride: Ride.fromJson(Map<String, dynamic>.from(j['ride'] as Map)),
      );
}

/// A ride the person offers. [departureAt] is an instant; the server checks lead time and range.
class RideDraft {
  const RideDraft({
    required this.direction,
    required this.officeId,
    required this.vehicleId,
    required this.departureAt,
    required this.seats,
    required this.zoneIds,
    this.notes,
  });

  final CommuteDirection direction;
  final String officeId;
  final String vehicleId;
  final DateTime departureAt;
  final int seats;
  final List<String> zoneIds;
  final String? notes;

  Map<String, dynamic> toJson() => {
        'direction': direction.api,
        'officeId': officeId,
        'vehicleId': vehicleId,
        'departureAt': departureAt.toUtc().toIso8601String(),
        'seats': seats,
        'zoneIds': zoneIds,
        if (notes != null && notes!.trim().isNotEmpty) 'notes': notes!.trim(),
      };
}

enum TripScope {
  upcoming('upcoming'),
  past('past');

  const TripScope(this.api);
  final String api;
}
