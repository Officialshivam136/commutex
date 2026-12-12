import 'package:commutex/features/commute/domain/commute.dart';
import 'package:commutex/features/rides/domain/ride.dart';
import 'package:commutex/features/vehicles/domain/vehicle.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fake_rides.dart';

void main() {
  group('India time', () {
    test('a day and minutes in India become the right instant', () {
      // 9:00 AM IST is 03:30 UTC.
      expect(istInstant(2030, 1, 15, 9 * 60), DateTime.utc(2030, 1, 15, 3, 30));
      // 12:30 AM in India is still the previous day in UTC.
      expect(istInstant(2030, 1, 15, 30), DateTime.utc(2030, 1, 14, 19));
    });

    test('times and dates are read in India, whatever the phone says', () {
      final ride = DateTime.utc(2030, 1, 15, 3, 30);
      expect(rideTime(ride), '9:00 AM');
      expect(istDateOf(ride), '2030-01-15');
      // 20:00 UTC on the 14th is 1:30 AM on the 15th in India.
      expect(istDateOf(DateTime.utc(2030, 1, 14, 20)), '2030-01-15');
      expect(rideTime(DateTime.utc(2030, 1, 14, 20)), '1:30 AM');
    });

    test('Today, Tomorrow, then a short date', () {
      final ride = DateTime.utc(2030, 1, 15, 3, 30);
      expect(rideDay(ride, now: DateTime.utc(2030, 1, 15, 1)), 'Today');
      expect(rideDay(ride, now: DateTime.utc(2030, 1, 14, 5)), 'Tomorrow');
      expect(rideDay(ride, now: DateTime.utc(2030, 1, 10, 5)), 'Tue, 15 Jan');
      // The India day decides, not the UTC day: 1:30 AM IST on the 15th is already "Today".
      expect(rideDay(ride, now: DateTime.utc(2030, 1, 14, 20)), 'Today');
    });
  });

  group('Ride.fromJson', () {
    test('reads a ride someone else offers', () {
      final r = Ride.fromJson(rideJson(notes: 'Leaving sharp', match: {
        'score': 80,
        'reasons': ['Your office', 'Leaves within your usual time']
      }));

      expect(r.id, 'ride-1');
      expect(r.direction, CommuteDirection.morning);
      expect(r.state, RideState.open);
      expect(r.isOpen, isTrue);
      expect(r.isFull, isFalse);
      expect(r.seatsAvailable, 3);
      expect(r.areas.map((a) => a.name), ['Indiranagar', 'Koramangala']);
      expect(r.office.name, 'Head Office');
      expect(r.driver.name, 'Rahul Verma');
      expect(r.vehicle?.title, 'Grey Honda City');
      expect(r.vehicle?.registrationMasked, 'KA01••4521');
      expect(r.vehicle?.verification, VerificationStatus.verified);
      expect(r.suggestedContribution, 25);
      expect(r.notes, 'Leaving sharp');
      expect(
          r.match?.reasons, ['Your office', 'Leaves within your usual time']);
      expect(r.myBooking, isNull);
      expect(r.requests, isEmpty);
    });

    test('a ride with no seats left is full; a cancelled one says so', () {
      expect(Ride.fromJson(rideJson(seatsAvailable: 0)).isFull, isTrue);
      final cancelled = Ride.fromJson(
          rideJson(state: 'CANCELLED', cancelReason: 'Car trouble'));
      expect(cancelled.state, RideState.cancelled);
      expect(cancelled.isOpen, isFalse);
      expect(cancelled.cancelReason, 'Car trouble');
    });

    test('the driver sees every request, split into waiting and confirmed', () {
      final r = Ride.fromJson(rideJson(isMine: true, requests: [
        bookingJson(id: 'b1', status: 'REQUESTED'),
        bookingJson(id: 'b2', status: 'CONFIRMED', passengerName: 'Anil Rao'),
        bookingJson(id: 'b3', status: 'DECLINED'),
      ]));
      expect(r.isMine, isTrue);
      expect(r.pendingRequests.map((b) => b.id), ['b1']);
      expect(r.confirmedRiders.map((b) => b.passenger.name), ['Anil Rao']);
    });

    test('a rider sees only their own booking', () {
      final r = Ride.fromJson(
          rideJson(myBooking: bookingJson(id: 'mine', status: 'CONFIRMED')));
      expect(r.myBooking?.status, BookingStatus.confirmed);
      expect(r.myBooking!.status.isActive, isTrue);
      expect(BookingStatus.declined.isActive, isFalse);
      expect(BookingStatus.cancelled.isActive, isFalse);
    });

    test('a driver rating appears only when the server sends one', () {
      final json = rideJson();
      (json['driver'] as Map<String, dynamic>)['rating'] = {
        'average': 4.6,
        'count': 12
      };
      final p = Ride.fromJson(json).driver;
      expect(p.ratingAverage, 4.6);
      expect(p.ratingCount, 12);
      expect(Ride.fromJson(rideJson()).driver.ratingAverage, isNull);
    });

    test('unknown values fall back safely', () {
      expect(RideState.parse('???'), RideState.open);
      expect(BookingStatus.parse(null), BookingStatus.requested);
    });
  });

  test('a ride offer is sent with API names, UTC time and trimmed notes', () {
    final draft = RideDraft(
      direction: CommuteDirection.evening,
      officeId: 'office-1',
      vehicleId: 'veh-1',
      departureAt: istInstant(2030, 1, 15, 18 * 60),
      seats: 2,
      zoneIds: const ['zone-1', 'zone-2'],
      notes: '  AC on  ',
    );
    expect(draft.toJson(), {
      'direction': 'EVENING',
      'officeId': 'office-1',
      'vehicleId': 'veh-1',
      'departureAt': '2030-01-15T12:30:00.000Z',
      'seats': 2,
      'zoneIds': ['zone-1', 'zone-2'],
      'notes': 'AC on',
    });
    expect(
      RideDraft(
              direction: CommuteDirection.morning,
              officeId: 'o',
              vehicleId: 'v',
              departureAt: DateTime.utc(2030),
              seats: 1,
              zoneIds: const ['z'],
              notes: '   ')
          .toJson(),
      isNot(contains('notes')),
    );
  });
}
