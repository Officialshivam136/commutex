import 'package:dio/dio.dart';
import 'package:geolocator/geolocator.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../domain/live_location.dart';
import '../domain/location_repository.dart';

class LocationRepositoryImpl implements LocationRepository {
  LocationRepositoryImpl(this._api);

  final ApiClient _api;

  Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on DioException catch (e) {
      throw ApiException.from(e);
    }
  }

  @override
  Future<void> share(String rideId, GeoFix at) => _guard(() async {
        await _api.dio.put<void>('/rides/$rideId/location', data: {
          'lat': at.lat,
          'lng': at.lng,
          'accuracyM': at.accuracyM?.round(),
        });
      });

  @override
  Future<void> stop(String rideId) => _guard(() async {
        await _api.dio.delete<void>('/rides/$rideId/location');
      });

  @override
  Future<List<SharedLocation>> others(String rideId) => _guard(() async {
        final res =
            await _api.dio.get<List<dynamic>>('/rides/$rideId/locations');
        return [
          for (final l in res.data!)
            SharedLocation.fromJson(Map<String, dynamic>.from(l as Map))
        ];
      });
}

/// GPS through the geolocator plugin. Foreground only: updates stop when the app is closed, by design.
class GeolocatorSource implements LocationSource {
  @override
  Future<String?> ensurePermission() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      return 'Location is switched off on this phone. Turn it on to share.';
    }
    var p = await Geolocator.checkPermission();
    if (p == LocationPermission.denied) {
      p = await Geolocator.requestPermission();
    }
    return switch (p) {
      LocationPermission.denied => 'Location permission was refused.',
      LocationPermission.deniedForever =>
        'Location permission is blocked. You can allow it in the phone’s app settings.',
      _ => null,
    };
  }

  @override
  Stream<GeoFix> positions() => Geolocator.getPositionStream(
        locationSettings: const LocationSettings(
            accuracy: LocationAccuracy.high, distanceFilter: 25),
      ).map((p) =>
          GeoFix(lat: p.latitude, lng: p.longitude, accuracyM: p.accuracy));
}
