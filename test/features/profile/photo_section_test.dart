import 'package:commutex/app/routes.dart';
import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/profile/domain/app_user.dart';
import 'package:commutex/features/profile/domain/photo_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fakes.dart';
import '../../helpers/pump_app.dart';

const _avatarPath = '/users/user-1/avatar?v=abc';

void main() {
  late FakeAuthRepository auth;
  late FakeUserRepository users;
  late FakePhotoPicker photos;

  setUp(() {
    auth = FakeAuthRepository()..restoreResult = buildUser();
    users = FakeUserRepository();
    photos = FakePhotoPicker();
  });

  AppUser withPhoto({bool showPhoto = true}) =>
      AppUser.fromJson(userJson(avatarUrl: _avatarPath, showPhoto: showPhoto));

  Future<ProviderContainer> open(WidgetTester tester) async {
    final c = await pumpApp(tester, auth: auth, users: users, photos: photos);
    await openRoute(tester, c, Routes.editProfile);
    return c;
  }

  group('profile photo', () {
    testWidgets('with no photo it offers to add one, and has nothing to hide',
        (tester) async {
      await open(tester);
      expect(find.text('Add photo'), findsOneWidget);
      expect(find.widgetWithText(TextButton, 'Remove'), findsNothing);
      expect(find.byKey(const Key('show-photo')), findsNothing);
    });

    testWidgets(
        'adding one uploads the picked bytes with the type from the bytes, then shows the new state',
        (tester) async {
      photos.next = PickedPhoto(tinyPng, 'image/png');
      users.photoResult = withPhoto();
      await open(tester);

      await tapText(tester, 'Add photo');
      expect(find.text('Choose from gallery'), findsOneWidget);
      expect(find.text('Take a photo'), findsOneWidget);
      await tapText(tester, 'Choose from gallery');

      expect(photos.sources, [PhotoSource.gallery]);
      expect(users.lastUploadBytes, tinyPng);
      expect(users.lastUploadType, 'image/png');
      expect(find.text('Photo updated.'), findsOneWidget);
      expect(find.text('Change photo'), findsOneWidget);
      expect(find.widgetWithText(TextButton, 'Remove'), findsOneWidget);
      expect(find.byKey(const Key('show-photo')), findsOneWidget);
      expect(users.calls, contains('downloadPhoto:$_avatarPath'),
          reason: 'the avatar fetches the new photo');
    });

    testWidgets('taking a photo uses the camera', (tester) async {
      photos.next = PickedPhoto(tinyPng, 'image/png');
      users.photoResult = withPhoto();
      await open(tester);

      await tapText(tester, 'Add photo');
      await tapText(tester, 'Take a photo');
      expect(photos.sources, [PhotoSource.camera]);
      expect(users.calls, contains('uploadPhoto'));
    });

    testWidgets('cancelling the picker uploads nothing', (tester) async {
      photos.next = null;
      await open(tester);
      await tapText(tester, 'Add photo');
      await tapText(tester, 'Choose from gallery');

      expect(photos.sources, [PhotoSource.gallery]);
      expect(users.calls, isNot(contains('uploadPhoto')));
      expect(find.text('Add photo'), findsOneWidget);
    });

    testWidgets("dismissing the chooser without picking does nothing",
        (tester) async {
      await open(tester);
      await tapText(tester, 'Add photo');
      await tester.tapAt(const Offset(10, 10)); // the scrim
      await settle(tester);
      expect(photos.sources, isEmpty);
      expect(users.calls, isNot(contains('uploadPhoto')));
    });

    testWidgets("the server's refusal is shown, and the screen stays usable",
        (tester) async {
      photos.next = PickedPhoto(
          Uint8List.fromList([1, 2, 3]), 'application/octet-stream');
      users.photoError = const ApiException(
        code: 'UNSUPPORTED_IMAGE',
        message: 'That image type is not supported. Use JPEG, PNG or WebP.',
        statusCode: 415,
      );
      await open(tester);
      await tapText(tester, 'Add photo');
      await tapText(tester, 'Choose from gallery');

      expect(
          find.text('That image type is not supported. Use JPEG, PNG or WebP.'),
          findsOneWidget);
      expect(find.text('Add photo'), findsOneWidget);
      expect(find.text('Photo updated.'), findsNothing);
    });

    testWidgets('a denied photo permission is explained in plain words',
        (tester) async {
      photos.error = PlatformException(code: 'photo_access_denied');
      await open(tester);
      await tapText(tester, 'Add photo');
      await tapText(tester, 'Choose from gallery');
      expect(find.textContaining("Couldn't open your photos"), findsOneWidget);
    });

    testWidgets(
        'removing the photo returns to initials and hides the visibility switch',
        (tester) async {
      auth.restoreResult = withPhoto();
      users.photoResult = buildUser();
      await open(tester);
      expect(find.text('Change photo'), findsOneWidget);

      await tester.tap(find.widgetWithText(TextButton, 'Remove'));
      await settle(tester);
      expect(users.calls, contains('removePhoto'));
      expect(find.text('Add photo'), findsOneWidget);
      expect(find.byKey(const Key('show-photo')), findsNothing);
    });

    testWidgets(
        "the switch controls whether coworkers see the photo, and says who can",
        (tester) async {
      auth.restoreResult = withPhoto();
      users.updateResult = withPhoto(showPhoto: false);
      await open(tester);

      expect(find.text('Show my photo to coworkers'), findsOneWidget);
      expect(find.textContaining('Only people in your company can see it'),
          findsOneWidget);
      expect(
          tester
              .widget<SwitchListTile>(find.byKey(const Key('show-photo')))
              .value,
          isTrue);

      await tapKey(tester, 'show-photo');
      expect(users.lastUpdate?.showPhoto, isFalse);
      expect(
          tester
              .widget<SwitchListTile>(find.byKey(const Key('show-photo')))
              .value,
          isFalse);
    });

    testWidgets(
        'a failed visibility change is reported and the switch stays as it was',
        (tester) async {
      auth.restoreResult = withPhoto();
      users.updateError = ApiException.network();
      await open(tester);

      await tapKey(tester, 'show-photo');
      expect(find.textContaining('Check your connection'), findsOneWidget);
      expect(
          tester
              .widget<SwitchListTile>(find.byKey(const Key('show-photo')))
              .value,
          isTrue);
    });

    testWidgets(
        'a photo that cannot be fetched falls back to initials without an error',
        (tester) async {
      auth.restoreResult = withPhoto();
      users.downloadError = ApiException.network();
      await open(tester);
      expect(find.text('PS'), findsWidgets);
      expect(tester.takeException(), isNull);
    });
  });
}
