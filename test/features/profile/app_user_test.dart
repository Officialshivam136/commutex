import 'package:commutex/features/profile/domain/app_user.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fakes.dart';

void main() {
  group('AppUser.fromJson', () {
    test('parses a complete account', () {
      final u = AppUser.fromJson(userJson(
        designation: 'Engineer',
        phone: '+919812345678',
        emergencyContact: {'name': 'Asha Rao', 'phone': '9876543210'},
        deletionScheduledFor: '2026-12-01T10:00:00.000Z',
      ));
      expect(u.email, 'priya@acme.test');
      expect(u.role, UserRole.employee);
      expect(u.status, UserStatus.active);
      expect(u.emailVerified, isTrue);
      expect(u.companyApproved, isTrue);
      expect(u.companyName, 'Acme');
      expect(u.profile.completed, isTrue);
      expect(u.profile.commuteMode, CommuteMode.both);
      expect(u.profile.emergencyContact?.name, 'Asha Rao');
      expect(u.deletionScheduledFor, isNotNull);
      expect(u.displayName, 'Priya Sharma');
      expect(u.firstName, 'Priya');
    });

    test('copes with an empty profile and falls back to the email name', () {
      final u = AppUser.fromJson(userJson(
          completed: false,
          status: 'PENDING_APPROVAL',
          companyApproved: false));
      expect(u.status, UserStatus.pendingApproval);
      expect(u.companyApproved, isFalse);
      expect(u.profile.completed, isFalse);
      expect(u.profile.fullName, isNull);
      expect(u.profile.commuteMode, isNull);
      expect(u.displayName, 'priya');
    });

    test('maps every server status and role', () {
      for (final s in UserStatus.values) {
        expect(UserStatus.parse(s.api), s);
      }
      for (final r in UserRole.values) {
        expect(UserRole.parse(r.api), r);
      }
      for (final m in CommuteMode.values) {
        expect(CommuteMode.parse(m.api), m);
      }
      expect(CommuteMode.parse(null), isNull);
      expect(CommuteMode.parse('SPACESHIP'), isNull);
    });
  });

  group('ProfileUpdate.toJson', () {
    test('sends only what is set', () {
      expect(const ProfileUpdate().toJson(), isEmpty);
      expect(
        const ProfileUpdate(
                fullName: 'Priya Sharma', commuteMode: CommuteMode.driver)
            .toJson(),
        {'fullName': 'Priya Sharma', 'commuteMode': 'DRIVER'},
      );
    });

    test('sends an explicit null to clear optional fields', () {
      expect(
        const ProfileUpdate(
                clearDesignation: true,
                clearPhone: true,
                clearEmergencyContact: true)
            .toJson(),
        {'designation': null, 'phone': null, 'emergencyContact': null},
      );
    });

    test('a value wins over nothing, and clearing wins over a stale value', () {
      expect(
        const ProfileUpdate(
          designation: 'Engineer',
          phone: '9812345678',
          emergencyContact:
              EmergencyContact(name: 'Asha Rao', phone: '9876543210'),
        ).toJson(),
        {
          'designation': 'Engineer',
          'phone': '9812345678',
          'emergencyContact': {'name': 'Asha Rao', 'phone': '9876543210'},
        },
      );
      expect(
          const ProfileUpdate(designation: 'x', clearDesignation: true)
              .toJson(),
          {'designation': null});
    });
  });
}
