import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/providers.dart';
import '../../profile/data/user_repository_impl.dart';
import '../../push/presentation/push_providers.dart';
import '../../profile/domain/app_user.dart';
import '../../profile/domain/user_repository.dart';
import '../data/auth_repository_impl.dart';
import '../domain/auth_repository.dart';

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => AuthRepositoryImpl(
      ref.watch(apiClientProvider), ref.watch(tokenStorageProvider)),
);

final userRepositoryProvider = Provider<UserRepository>(
  (ref) => UserRepositoryImpl(ref.watch(apiClientProvider)),
);

/// Where the app is in the sign-in lifecycle.
sealed class SessionState {
  const SessionState();
}

/// Looking for a stored session.
class SessionBooting extends SessionState {
  const SessionBooting();
}

/// A stored session exists but the server could not be reached; the user can retry.
class SessionBootFailed extends SessionState {
  const SessionBootFailed(this.message);
  final String message;
}

class SessionSignedOut extends SessionState {
  const SessionSignedOut({this.notice});

  /// Why the user is signed out, when it was not their own choice.
  final String? notice;
}

class SessionSignedIn extends SessionState {
  const SessionSignedIn(this.user);
  final AppUser user;
}

/// Owns the signed-in user. Actions throw [ApiException] so screens can show the reason.
class SessionController extends Notifier<SessionState> {
  AuthRepository get _auth => ref.read(authRepositoryProvider);
  UserRepository get _users => ref.read(userRepositoryProvider);

  @override
  SessionState build() {
    final sub = ref
        .watch(sessionExpiryBusProvider)
        .stream
        .listen((_) => sessionExpired());
    ref.onDispose(sub.cancel);
    Future.microtask(restore);
    return const SessionBooting();
  }

  Future<void> restore() async {
    state = const SessionBooting();
    try {
      final user = await _auth.restoreSession();
      state = user == null ? const SessionSignedOut() : SessionSignedIn(user);
    } on ApiException catch (e) {
      state = SessionBootFailed(e.message);
    }
  }

  Future<void> login({required String email, required String password}) async {
    state =
        SessionSignedIn(await _auth.login(email: email, password: password));
  }

  Future<void> verifyEmail(
      {required String email, required String code}) async {
    state = SessionSignedIn(await _auth.verifyEmail(email: email, code: code));
  }

  Future<void> logout() async {
    // While the session still works: stop this phone receiving this person's notifications.
    await unregisterThisDevice(ref);
    await _auth.logout();
    state = const SessionSignedOut();
  }

  /// The server ended the session (refresh rejected). Idempotent.
  void sessionExpired() {
    if (state is SessionSignedIn) {
      state = const SessionSignedOut(
          notice: 'Your session has ended. Please sign in again.');
    }
  }

  Future<void> refreshUser() async {
    state = SessionSignedIn(await _users.me());
  }

  Future<void> updateProfile(ProfileUpdate update) async {
    state = SessionSignedIn(await _users.updateProfile(update));
  }

  Future<void> updatePhoto(Uint8List bytes, String contentType) async {
    state = SessionSignedIn(await _users.uploadPhoto(bytes, contentType));
  }

  Future<void> removePhoto() async {
    state = SessionSignedIn(await _users.removePhoto());
  }

  /// Schedules deletion. The server signs every device out, so this one is signed out too.
  Future<void> requestDeletion(String password) async {
    final date = await _users.requestDeletion(password: password);
    await _auth.clearLocalSession();
    state = SessionSignedOut(
      notice:
          'Your account will be deleted on ${DateFormat.yMMMMd().format(date)}. '
          'Sign in before then if you change your mind.',
    );
  }

  Future<void> cancelDeletion() async {
    state = SessionSignedIn(await _users.cancelDeletion());
  }
}

final sessionControllerProvider =
    NotifierProvider<SessionController, SessionState>(SessionController.new);

/// Whether the intro slides have been seen on this device.
class OnboardingSeen extends Notifier<bool> {
  static const _key = 'onboarding_seen';

  @override
  bool build() => ref.watch(sharedPreferencesProvider).getBool(_key) ?? false;

  Future<void> markSeen() async {
    state = true;
    await ref.read(sharedPreferencesProvider).setBool(_key, true);
  }
}

final onboardingSeenProvider =
    NotifierProvider<OnboardingSeen, bool>(OnboardingSeen.new);
