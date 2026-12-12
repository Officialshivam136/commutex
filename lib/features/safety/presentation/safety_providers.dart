import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/providers.dart';
import '../../rides/domain/ride.dart';
import '../../rides/presentation/ride_providers.dart';
import '../data/safety_repository_impl.dart';
import '../domain/safety.dart';
import '../domain/safety_repository.dart';

final safetyRepositoryProvider = Provider<SafetyRepository>(
  (ref) => SafetyRepositoryImpl(ref.watch(apiClientProvider)),
);

final myReportsProvider = FutureProvider.autoDispose<List<MyReport>>(
  (ref) => ref.watch(safetyRepositoryProvider).myReports(),
);

final blockedPeopleProvider = FutureProvider.autoDispose<List<BlockedPerson>>(
  (ref) => ref.watch(safetyRepositoryProvider).blocked(),
);

/// Starts a phone call. A provider so tests can answer without a dialer. Returns false if the device cannot place calls
/// (a computer, say), in which case the number is still on screen to dial from a phone.
typedef PhoneDialer = Future<bool> Function(String number);

final phoneDialerProvider = Provider<PhoneDialer>((ref) {
  return (number) async {
    final digits = number.replaceAll(RegExp(r'[^\d+]'), '');
    try {
      return await launchUrl(Uri(scheme: 'tel', path: digits));
    } catch (_) {
      return false;
    }
  };
});

/// Puts text on the clipboard. A provider so tests can see what was copied.
typedef Copier = Future<void> Function(String text);

final clipboardProvider = Provider<Copier>(
    (ref) => (text) => Clipboard.setData(ClipboardData(text: text)));

/// The viewer's next ride, as a rider with a confirmed seat or as the driver: what "share my trip" describes.
/// Null when there is none.
final nextRideProvider = FutureProvider.autoDispose<Ride?>((ref) async {
  final rides = ref.watch(rideRepositoryProvider);
  final trips = await rides.trips(TripScope.upcoming);
  final driving = await rides.mine(TripScope.upcoming);
  final candidates = [
    for (final t in trips)
      if (t.booking.status == BookingStatus.confirmed) t.ride,
    for (final r in driving)
      if (r.isOpen) r,
  ]..sort((a, b) => a.departureAt.compareTo(b.departureAt));
  return candidates.isEmpty ? null : candidates.first;
});
