import 'package:commutex/features/commute/domain/commute.dart';
import 'package:commutex/features/commute/domain/commute_format.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fakes.dart';

void main() {
  group('clock formatting', () {
    test('uses a 12-hour clock with AM and PM', () {
      expect(formatClock(0), '12:00 AM');
      expect(formatClock(5), '12:05 AM');
      expect(formatClock(510), '8:30 AM');
      expect(formatClock(720), '12:00 PM');
      expect(formatClock(780), '1:00 PM');
      expect(formatClock(1050), '5:30 PM');
      expect(formatClock(1439), '11:59 PM');
    });

    test('a window shares AM/PM when both ends do', () {
      expect(formatWindow(510, 555), '8:30 – 9:15 AM');
      expect(formatWindow(1050, 1125), '5:30 – 6:45 PM');
    });

    test('a window across noon keeps both', () {
      expect(formatWindow(690, 735), '11:30 AM – 12:15 PM');
    });
  });

  group('weekday summary', () {
    test('describes common patterns in words', () {
      expect(weekdaySummary([1, 2, 3, 4, 5]), 'Mon–Fri');
      expect(
          weekdaySummary([5, 4, 3, 2, 1]), 'Mon–Fri'); // order does not matter
      expect(weekdaySummary([1, 2, 3, 4, 5, 6, 7]), 'Every day');
      expect(weekdaySummary([6, 7]), 'Weekends');
      expect(weekdaySummary([1, 3, 5]), 'Mon, Wed, Fri');
      expect(weekdaySummary([1, 2]), 'Mon, Tue');
      expect(weekdaySummary([2, 3, 4]), 'Tue–Thu');
      expect(weekdaySummary([]), 'No days');
    });

    test('duplicates are ignored',
        () => expect(weekdaySummary([1, 1, 2, 2, 3]), 'Mon–Wed'));
  });

  group('clock conversion', () {
    test('round-trips between "HH:mm" and minutes after midnight', () {
      expect(parseClock('08:30'), 510);
      expect(parseClock('00:00'), 0);
      expect(parseClock('23:59'), 1439);
      expect(clockToApi(510), '08:30');
      expect(clockToApi(0), '00:00');
      expect(clockToApi(1439), '23:59');
      for (var m = 0; m < 1440; m += 7) {
        expect(parseClock(clockToApi(m)), m);
      }
    });
  });

  group('CommutePreference', () {
    test('parses the API shape', () {
      final p = CommutePreference.fromJson(commuteJson(
        direction: 'EVENING',
        start: '17:30',
        end: '18:45',
        weekdays: [1, 3, 5],
        vehiclePreference: 'TWO_WHEELER',
        maxDetourMin: 20,
        paused: true,
        distanceKm: 7.25,
      ));
      expect(p.direction, CommuteDirection.evening);
      expect(p.officeName, 'Head Office');
      expect(p.zoneName, 'Indiranagar');
      expect(p.startMin, 1050);
      expect(p.endMin, 1125);
      expect(p.weekdays, [1, 3, 5]);
      expect(p.vehiclePreference, VehiclePreference.twoWheeler);
      expect(p.maxDetourMin, 20);
      expect(p.paused, isTrue);
      expect(p.approxDistanceKm, 7.25);
    });

    test('a missing distance stays missing rather than becoming zero', () {
      expect(
          CommutePreference.fromJson(commuteJson(distanceKm: null))
              .approxDistanceKm,
          isNull);
    });

    test('a new commute is sent with the API names and clock strings', () {
      const draft = CommuteDraft(
        direction: CommuteDirection.morning,
        officeId: 'office-1',
        zoneId: 'zone-2',
        startMin: 510,
        endMin: 570,
        weekdays: [1, 2, 3],
        vehiclePreference: VehiclePreference.car,
        maxDetourMin: 15,
      );
      expect(draft.toJson(), {
        'officeId': 'office-1',
        'zoneId': 'zone-2',
        'startMin': 510,
        'endMin': 570,
        'weekdays': [1, 2, 3],
        'vehiclePreference': 'CAR',
        'maxDetourMin': 15,
      });
    });

    test('unknown enum values fall back safely', () {
      expect(VehiclePreference.parse('HOVERCRAFT'), VehiclePreference.any);
      expect(CommuteDirection.parse(null), CommuteDirection.morning);
    });
  });
}
