import 'dart:typed_data';

import 'app_user.dart';

/// The signed-in user's own account. Every method throws `ApiException` on failure.
abstract class UserRepository {
  Future<AppUser> me();

  Future<AppUser> updateProfile(ProfileUpdate update);

  /// Schedules account deletion (the server signs every device out). Returns the deletion date.
  Future<DateTime> requestDeletion({required String password});

  /// "Keep my account": cancels a pending deletion and returns the refreshed user.
  Future<AppUser> cancelDeletion();

  /// Uploads a profile photo. The server crops it square, re-encodes it and strips all metadata
  /// (including GPS). Returns the refreshed user.
  Future<AppUser> uploadPhoto(Uint8List bytes, String contentType);

  Future<AppUser> removePhoto();

  /// The bytes of the photo at [path], as given in `profile.avatarUrl`.
  Future<Uint8List> downloadPhoto(String path);
}
