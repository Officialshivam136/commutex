import 'package:commutex/core/network/api_client.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/core/network/token_storage.dart';
import 'package:commutex/features/rides/domain/ride.dart';
import 'package:commutex/features/safety/data/safety_repository_impl.dart';
import 'package:commutex/features/safety/domain/safety.dart';
import 'package:commutex/features/safety/presentation/emergency_screen.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fake_rides.dart';
import '../../helpers/fake_safety.dart';
import '../../helpers/fakes.dart';

void main() {
  group('parsing', () {
    test('a report keeps its category, status and the company’s outcome', () {
      final r = MyReport.fromJson(reportJson(
          status: 'RESOLVED',
          resolutionNote: 'The driver has been spoken to.'));
      expect(r.category, ReportCategory.unsafeDriving);
      expect(r.category.label, 'Unsafe driving');
      expect(r.status, ReportStatus.resolved);
      expect(r.status.label, 'Resolved');
      expect(r.resolutionNote, 'The driver has been spoken to.');
      expect(r.createdAt, DateTime.utc(2030, 1, 15, 5));
    });

    test(
        'every status has its plain words, and unknown values fall back safely',
        () {
      expect({
        for (final s in ReportStatus.values) s.api: s.label
      }, {
        'OPEN': 'Sent',
        'IN_REVIEW': 'Being reviewed',
        'RESOLVED': 'Resolved'
      });
      expect(ReportStatus.parse('???'), ReportStatus.open);
      expect(ReportCategory.parse(null), ReportCategory.other);
    });

    test('a blocked person has a name and a date', () {
      final b = BlockedPerson.fromJson(blockedJson());
      expect(b.userId, 'user-7');
      expect(b.name, 'Vikram Rao');
      expect(b.since, DateTime.utc(2030, 1, 10, 5));
    });
  });

  test('a report is sent with API names and trimmed details', () {
    const draft = ReportDraft(
        category: ReportCategory.harassment,
        details: '  He kept asking for my number.  ',
        subjectUserId: 'user-2',
        rideId: 'ride-1');
    expect(draft.toJson(), {
      'category': 'HARASSMENT',
      'details': 'He kept asking for my number.',
      'subjectUserId': 'user-2',
      'rideId': 'ride-1',
    });
    expect(
        const ReportDraft(
                category: ReportCategory.other,
                details: 'Something happened here.')
            .toJson(),
        containsPair('subjectUserId', null));
  });

  group('the repository', () {
    SafetyRepositoryImpl repo(FakeHttpAdapter a) =>
        SafetyRepositoryImpl(ApiClient(
            baseUrl: 'http://test/api',
            tokens: MemoryTokenStorage(),
            adapter: a,
            isWeb: false));

    test('sends a report', () async {
      final adapter = FakeHttpAdapter(
          (o) async => jsonBody(201, {'id': 'rep-1', 'status': 'OPEN'}));
      await repo(adapter).report(const ReportDraft(
          category: ReportCategory.safety,
          details: 'I felt unsafe on the way.',
          rideId: 'ride-1'));
      final r = adapter.requests.single;
      expect(r.method, 'POST');
      expect(r.path, '/reports');
      expect(r.data, containsPair('category', 'SAFETY'));
      expect(r.data, containsPair('rideId', 'ride-1'));
    });

    test('lists my reports and blocked people', () async {
      final reports = FakeHttpAdapter((o) async => jsonBody(
          200, [reportJson(), reportJson(id: 'rep-2', status: 'IN_REVIEW')]));
      final list = await repo(reports).myReports();
      expect(reports.requests.single.path, '/reports/mine');
      expect(list.map((r) => r.status),
          [ReportStatus.open, ReportStatus.inReview]);

      final blocks =
          FakeHttpAdapter((o) async => jsonBody(200, [blockedJson()]));
      expect((await repo(blocks).blocked()).single.name, 'Vikram Rao');
      expect(blocks.requests.single.path, '/blocks');
    });

    test('blocks and unblocks by person id', () async {
      final block =
          FakeHttpAdapter((o) async => jsonBody(201, {'userId': 'user-7'}));
      await repo(block).block('user-7');
      expect(block.requests.single.method, 'POST');
      expect(block.requests.single.path, '/blocks');
      expect(block.requests.single.data, {'userId': 'user-7'});

      final unblock = FakeHttpAdapter((o) async => emptyBody(204));
      await repo(unblock).unblock('user-7');
      expect(unblock.requests.single.method, 'DELETE');
      expect(unblock.requests.single.path, '/blocks/user-7');
    });

    test('the server’s refusals arrive with their code and field message',
        () async {
      final short = FakeHttpAdapter((o) async => apiError(
              400, 'VALIDATION_FAILED', 'Some fields need attention.',
              fields: [
                {
                  'field': 'details',
                  'message': 'Tell us a little more (at least 10 characters).'
                },
              ]));
      await expectLater(
        repo(short).report(const ReportDraft(
            category: ReportCategory.other, details: 'short')),
        throwsA(isA<ApiException>().having((e) => e.messageFor('details'),
            'details', contains('at least 10'))),
      );
      final many = FakeHttpAdapter((o) async => apiError(
          429, 'RATE_LIMITED', 'You have sent a lot of reports today.'));
      await expectLater(
        repo(many).report(const ReportDraft(
            category: ReportCategory.other, details: 'Another report here.')),
        throwsA(
            isA<ApiException>().having((e) => e.code, 'code', 'RATE_LIMITED')),
      );
    });
  });

  group('the trip description for someone you trust', () {
    final now = DateTime.utc(2030, 1, 10);

    test(
        'a rider describes the driver and vehicle, with only the end of the plate',
        () {
      final ride =
          Ride.fromJson(rideJson(myBooking: bookingJson(status: 'CONFIRMED')));
      final text = tripShareText(ride, company: 'Acme', now: now);
      expect(text, contains('with Rahul Verma (Acme)'));
      expect(text, contains('tue, 15 jan at 9:00 AM'));
      expect(text, contains('Indiranagar, Koramangala to Head Office'));
      expect(text, contains('Vehicle: Honda City, Grey, plate ending 4521.'));
      expect(text, isNot(contains('KA01')), reason: 'the plate is masked');
    });

    test(
        'a driver says "coworkers", and a ride with no vehicle leaves that part out',
        () {
      final json = rideJson(isMine: true)..['vehicle'] = null;
      final text =
          tripShareText(Ride.fromJson(json), company: 'Acme', now: now);
      expect(text, contains('with coworkers (Acme)'));
      expect(text, isNot(contains('Vehicle:')));
    });
  });
}
