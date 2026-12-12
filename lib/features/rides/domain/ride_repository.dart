import '../../commute/domain/commute.dart';
import 'ride.dart';

/// Finding, offering and joining rides. Every method throws `ApiException` on failure.
abstract class RideRepository {
  /// Open rides from coworkers, soonest first. Filters are optional.
  Future<List<Ride>> find(
      {CommuteDirection? direction, String? date, String? zoneId});

  /// Rides in the coming week that suit the person's own commute, best first, with reasons.
  Future<List<Ride>> recommended();

  /// Rides the person offers.
  Future<List<Ride>> mine(TripScope scope);

  /// Rides the person has a seat or request on.
  Future<List<Trip>> trips(TripScope scope);

  Future<Ride> get(String id);
  Future<Ride> offer(RideDraft draft);
  Future<Ride> cancel(String id, {String? reason});

  /// Asks for a seat, getting picked up at (or dropped from) [zoneId].
  Future<Ride> requestSeat(String rideId, String zoneId);

  /// Withdraws a request or gives up a confirmed seat.
  Future<void> cancelBooking(String bookingId);

  /// Rates someone the viewer shared a ride with, 1 to 5 stars, once the ride has left. Ratings are private:
  /// the comment is seen only by company admins, and an average is shown only from three ratings up.
  Future<void> rate(String rideId,
      {required String rateeId, required int score, String? comment});

  /// The driver's answer to a request. Returns the refreshed ride.
  Future<Ride> respond(String bookingId, {required bool accept});
}
