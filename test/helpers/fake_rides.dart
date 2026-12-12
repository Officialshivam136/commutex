import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/commute/domain/commute.dart';
import 'package:commutex/features/rides/domain/ride.dart';
import 'package:commutex/features/rides/domain/ride_repository.dart';

Map<String, dynamic> bookingJson({
  String id = 'book-1',
  String rideId = 'ride-1',
  String passengerId = 'user-9',
  String passengerName = 'Meera Nair',
  String zoneId = 'zone-1',
  String zoneName = 'Indiranagar',
  String status = 'REQUESTED',
}) =>
    {
      'id': id,
      'rideId': rideId,
      'passenger': {
        'id': passengerId,
        'name': passengerName,
        'designation': null,
        'photoUrl': null
      },
      'zone': {'id': zoneId, 'name': zoneName},
      'status': status,
      'createdAt': '2026-11-25T05:00:00.000Z',
    };

/// A ride as the API describes it. [departureAt] defaults to a fixed instant (9:00 AM India time).
Map<String, dynamic> rideJson({
  String id = 'ride-1',
  String direction = 'MORNING',
  String state = 'OPEN',
  String departureAt = '2030-01-15T03:30:00.000Z',
  int seatsOffered = 3,
  int seatsAvailable = 3,
  String? notes,
  bool isMine = false,
  String driverName = 'Rahul Verma',
  Map<String, dynamic>? myBooking,
  List<Map<String, dynamic>> requests = const [],
  Map<String, dynamic>? match,
  String? cancelReason,
  List<Map<String, String>>? areas,
  List<String> ratedIds = const [],
}) =>
    {
      'id': id,
      'direction': direction,
      'state': state,
      'departureAt': departureAt,
      'seatsOffered': seatsOffered,
      'seatsAvailable': seatsAvailable,
      'notes': notes,
      'office': {'id': 'office-1', 'name': 'Head Office'},
      'areas': areas ??
          [
            {'id': 'zone-1', 'name': 'Indiranagar'},
            {'id': 'zone-2', 'name': 'Koramangala'},
          ],
      'driver': <String, dynamic>{
        'id': 'user-2',
        'name': driverName,
        'designation': 'Product Manager',
        'photoUrl': null,
        'rating': null
      },
      'vehicle': {
        'category': 'CAR',
        'make': 'Honda',
        'model': 'City',
        'color': 'Grey',
        'registrationMasked': 'KA01••4521',
        'verification': 'VERIFIED',
      },
      'isMine': isMine,
      'approxDistanceKm': 6.5,
      'suggestedContribution': 25,
      'myBooking': myBooking,
      'requests': requests,
      'cancelReason': cancelReason,
      'ratedIds': <String>[...ratedIds],
      if (match != null) 'match': match,
    };

/// A scripted ride API. Rides are kept as the JSON the server would send, so changes round-trip
/// through the real parsing.
class FakeRideRepository implements RideRepository {
  FakeRideRepository(
      {List<Map<String, dynamic>>? open,
      List<Map<String, dynamic>>? offered,
      List<Map<String, dynamic>>? trips})
      : open = [...?open],
        offered = [...?offered],
        tripRides = [...?trips];

  /// Rides from other people.
  final List<Map<String, dynamic>> open;

  /// Rides I offer.
  final List<Map<String, dynamic>> offered;

  /// Rides I hold a booking on (each carries its `myBooking`).
  final List<Map<String, dynamic>> tripRides;

  final calls = <String>[];

  /// The scope asked for by each call to mine() or trips(), in order.
  final scopes = <TripScope>[];

  /// Fails reads (find, get, lists).
  ApiException? error;

  /// Fails actions (offer, cancel, request, respond), leaving reads working.
  ApiException? actionError;
  RideDraft? lastDraft;
  String? lastZoneId;
  String? lastCancelReason;
  bool? lastAccept;

  Map<String, dynamic> _find(String id) =>
      [...open, ...offered, ...tripRides].firstWhere((r) => r['id'] == id);

  void _maybeThrow() {
    if (error != null) throw error!;
  }

  void _maybeFail() {
    if (actionError != null) throw actionError!;
  }

  @override
  Future<List<Ride>> find(
      {CommuteDirection? direction, String? date, String? zoneId}) async {
    calls.add('find');
    _maybeThrow();
    return [
      for (final r in open)
        if (direction == null || r['direction'] == direction.api)
          Ride.fromJson(r)
    ];
  }

  @override
  Future<List<Ride>> recommended() async {
    calls.add('recommended');
    return [
      for (final r in open)
        if (r['match'] != null) Ride.fromJson(r)
    ];
  }

  @override
  Future<List<Ride>> mine(TripScope scope) async {
    calls.add('mine');
    scopes.add(scope);
    _maybeThrow();
    return [for (final r in offered) Ride.fromJson(r)];
  }

  @override
  Future<List<Trip>> trips(TripScope scope) async {
    calls.add('trips');
    scopes.add(scope);
    _maybeThrow();
    return [
      for (final r in tripRides)
        Trip(
            ride: Ride.fromJson(r),
            booking: Booking.fromJson(
                Map<String, dynamic>.from(r['myBooking'] as Map))),
    ];
  }

  @override
  Future<Ride> get(String id) async {
    calls.add('get');
    _maybeThrow();
    return Ride.fromJson(_find(id));
  }

  @override
  Future<Ride> offer(RideDraft draft) async {
    calls.add('offer');
    lastDraft = draft;
    _maybeFail();
    final json = rideJson(
      id: 'ride-new',
      direction: draft.direction.api,
      isMine: true,
      seatsOffered: draft.seats,
      seatsAvailable: draft.seats,
      departureAt: draft.departureAt.toUtc().toIso8601String(),
    );
    offered.add(json);
    return Ride.fromJson(json);
  }

  @override
  Future<Ride> cancel(String id, {String? reason}) async {
    calls.add('cancel');
    lastCancelReason = reason;
    _maybeFail();
    final json = _find(id);
    json['state'] = 'CANCELLED';
    json['cancelReason'] = reason;
    return Ride.fromJson(json);
  }

  @override
  Future<Ride> requestSeat(String rideId, String zoneId) async {
    calls.add('requestSeat');
    lastZoneId = zoneId;
    _maybeFail();
    final json = _find(rideId);
    json['myBooking'] = bookingJson(
        id: 'book-mine',
        rideId: rideId,
        zoneId: zoneId,
        passengerName: 'Priya Sharma',
        passengerId: 'user-1');
    return Ride.fromJson(json);
  }

  @override
  Future<void> cancelBooking(String bookingId) async {
    calls.add('cancelBooking:$bookingId');
    _maybeFail();
    for (final r in [...open, ...tripRides]) {
      if ((r['myBooking'] as Map?)?['id'] == bookingId) r['myBooking'] = null;
    }
  }

  /// Every rating given, as (rideId, rateeId, score, comment).
  final ratings = <(String, String, int, String?)>[];

  @override
  Future<void> rate(String rideId,
      {required String rateeId, required int score, String? comment}) async {
    calls.add('rate:$rateeId');
    _maybeFail();
    ratings.add((rideId, rateeId, score, comment));
    final json = _find(rideId);
    json['ratedIds'] = [...(json['ratedIds'] as List), rateeId];
  }

  @override
  Future<Ride> respond(String bookingId, {required bool accept}) async {
    calls.add('respond:$bookingId');
    lastAccept = accept;
    _maybeFail();
    for (final r in offered) {
      for (final b in (r['requests'] as List).cast<Map<String, dynamic>>()) {
        if (b['id'] == bookingId) {
          b['status'] = accept ? 'CONFIRMED' : 'DECLINED';
          if (accept) r['seatsAvailable'] = (r['seatsAvailable'] as int) - 1;
          return Ride.fromJson(r);
        }
      }
    }
    throw StateError('no such booking');
  }
}
