import '../../profile/domain/app_user.dart';

/// Sign-up, sign-in and session lifecycle. Every method throws `ApiException` on failure.
abstract class AuthRepository {
  /// Starts registration; the server emails a 6-digit code. Succeeds identically whether or not
  /// the address already has an account.
  Future<void> register({required String email, required String password});

  Future<void> resendCode(String email);

  /// Verifies the code and signs the user in.
  Future<AppUser> verifyEmail({required String email, required String code});

  Future<AppUser> login({required String email, required String password});

  Future<void> forgotPassword(String email);

  Future<void> resetPassword(
      {required String email,
      required String code,
      required String newPassword});

  /// Ends the session on the server (best effort) and forgets it on this device.
  Future<void> logout();

  /// Forgets the stored session on this device without calling the server.
  Future<void> clearLocalSession();

  /// The user for a stored session, or null if there is none or the server no longer accepts it.
  /// Throws a network `ApiException` if the server cannot be reached, so the caller can retry
  /// instead of wrongly signing the user out.
  Future<AppUser?> restoreSession();
}
