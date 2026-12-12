import 'package:commutex/features/vehicles/domain/vehicle.dart';
import 'package:commutex/features/vehicles/domain/vehicle_rules.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fakes.dart';

void main() {
  group('registration numbers (the same table the backend tests use)', () {
    test('are normalised: upper case, no spaces, dashes or dots', () {
      expect(VehicleRules.normalizeRegistration('ka 01-ab 1234'), 'KA01AB1234');
      expect(
          VehicleRules.normalizeRegistration(' KA.01.AB.1234 '), 'KA01AB1234');
    });

    for (final plate in [
      'KA01AB1234',
      'MH12DE1433',
      'DL1CAB1234',
      'TN09B1234',
      'KA011234',
      '22BH1234AA',
      '21BH0001A'
    ]) {
      test('accepts $plate',
          () => expect(VehicleRules.isValidRegistration(plate), isTrue));
    }

    for (final plate in [
      '',
      'KA',
      'KA1234',
      'ABC1234',
      'KA01AB123',
      'KA01AB12345',
      '12345678',
      'KA01AB123X',
      'K@01AB1234',
      '22BH1234',
      '22BH1234ABC',
      'XX00BH1234A',
    ]) {
      test('rejects "$plate"',
          () => expect(VehicleRules.isValidRegistration(plate), isFalse));
    }

    test(
        'registrationError explains what is wrong, and accepts what the person typed with spaces',
        () {
      expect(VehicleRules.registrationError(null),
          'Enter the registration number.');
      expect(VehicleRules.registrationError('   '),
          'Enter the registration number.');
      expect(VehicleRules.registrationError('HELLO'),
          contains('valid Indian registration number'));
      expect(VehicleRules.registrationError('ka 01 ab 1234'), isNull);
    });
  });

  group('seats', () {
    test('a car offers 1 to 6 seats; a two-wheeler exactly one', () {
      expect(VehicleRules.capacityChoices(VehicleCategory.car),
          [1, 2, 3, 4, 5, 6]);
      expect(VehicleRules.capacityChoices(VehicleCategory.twoWheeler), [1]);
    });

    test('the limit on vehicles per person matches the server',
        () => expect(VehicleRules.maxVehicles, 5));
  });

  group('safety rules', () {
    test('cars mention seat belts and not helmets; bikes the reverse', () {
      final car = VehicleRules.safetyRules(VehicleCategory.car).join(' ');
      final bike =
          VehicleRules.safetyRules(VehicleCategory.twoWheeler).join(' ');
      expect(car, contains('seat belt'));
      expect(car, isNot(contains('helmet')));
      expect(bike, contains('helmets'));
      expect(bike, contains('only one pillion'));
    });

    test('both are honest that CommuteX does not check any of it', () {
      for (final c in VehicleCategory.values) {
        expect(VehicleRules.safetyRules(c).join(' '),
            contains('CommuteX does not check'));
      }
    });
  });

  group('ineligible reasons', () {
    test('every reason has a plain-language message that says what to do', () {
      for (final r in IneligibleReason.values) {
        expect(VehicleRules.ineligibleMessage(r), isNotEmpty);
      }
      expect(VehicleRules.ineligibleMessage(IneligibleReason.rejected),
          contains('Correct its details'));
      expect(
          VehicleRules.ineligibleMessage(IneligibleReason.twoWheelersDisabled),
          contains("isn't enabled"));
      expect(
          VehicleRules.ineligibleMessage(IneligibleReason.verificationRequired),
          contains('verify'));
      expect(VehicleRules.ineligibleMessage(IneligibleReason.insuranceExpired),
          contains('insurance'));
      expect(IneligibleReason.parse('INSURANCE_EXPIRED'),
          IneligibleReason.insuranceExpired);
    });
  });

  group('Vehicle model', () {
    test('parses the API shape', () {
      final v = Vehicle.fromJson(vehicleJson(
        color: 'White',
        status: 'REJECTED',
        note: 'Plate unreadable',
        eligible: false,
        ineligibleReason: 'REJECTED',
      ));
      expect(v.title, 'Maruti Suzuki Swift');
      expect(v.category, VehicleCategory.car);
      expect(v.color, 'White');
      expect(v.passengerCapacity, 3);
      expect(v.verificationStatus, VerificationStatus.rejected);
      expect(v.verificationNote, 'Plate unreadable');
      expect(v.eligibleForRides, isFalse);
      expect(v.ineligibleReason, IneligibleReason.rejected);
      expect(v.rulesAcceptedAt, isNotNull);
    });

    test('unknown or missing values fall back to the least privileged reading',
        () {
      expect(VerificationStatus.parse('SOMETHING_NEW'),
          VerificationStatus.selfDeclared);
      expect(VerificationStatus.parse(null), VerificationStatus.selfDeclared);
      expect(IneligibleReason.parse('SOMETHING_NEW'), isNull);
      expect(VehicleCategory.parse(null), VehicleCategory.car);
    });

    test(
        'a new vehicle omits an empty colour and always sends the accepted rules',
        () {
      const draft = VehicleDraft(
        category: VehicleCategory.car,
        make: 'Maruti Suzuki',
        model: 'Swift',
        color: '',
        registrationNumber: 'KA01AB1234',
        passengerCapacity: 3,
        acceptSafetyRules: true,
      );
      expect(draft.toJson(), {
        'category': 'CAR',
        'make': 'Maruti Suzuki',
        'model': 'Swift',
        'registrationNumber': 'KA01AB1234',
        'passengerCapacity': 3,
        'acceptSafetyRules': true,
      });
    });

    test(
        'an update sends only what changed, and an explicit null to clear the colour',
        () {
      expect(const VehicleUpdate().toJson(), isEmpty);
      expect(const VehicleUpdate(model: 'Dzire').toJson(), {'model': 'Dzire'});
      expect(const VehicleUpdate(clearColor: true).toJson(), {'color': null});
      expect(const VehicleUpdate(color: 'Red').toJson(), {'color': 'Red'});
    });
  });
}
