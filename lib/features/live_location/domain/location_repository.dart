import 'live_location.dart';

/// Opt-in live location for one ride. Every method throws `ApiException` on failure.
abstract class LocationRepository {
  Future<void> share(String rideId, GeoFix at);

  /// Stops sharing; the server deletes the saved position.
  Future<void> stop(String rideId);

  /// The latest positions of the other people on the ride who are sharing.
  Future<List<SharedLocation>> others(String rideId);
}

/// The phone's GPS. A seam so tests don't need a device.
abstract class LocationSource {
  /// Asks for permission if needed. Returns null when granted, otherwise a message to show the person.
  Future<String?> ensurePermission();

  /// A position now and then while the screen is open.
  Stream<GeoFix> positions();
}
