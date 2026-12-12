import '../features/auth/presentation/session_controller.dart';
import '../features/profile/domain/app_user.dart';
import 'routes.dart';

/// Where a signed-in user belongs right now, given what the server says about their account.
String homeFor(AppUser user) {
  if (user.status == UserStatus.deletionPending) return Routes.deletionPending;
  if (!user.profile.completed) return Routes.profileSetup;
  if (user.status == UserStatus.pendingApproval) return Routes.pendingApproval;
  return Routes.home;
}

bool _allowed(AppUser user, String path) {
  if (path == Routes.privacy) return true;
  if (user.status == UserStatus.deletionPending) {
    return path == Routes.deletionPending;
  }
  if (!user.profile.completed) return path == Routes.profileSetup;
  switch (user.status) {
    case UserStatus.active:
      return Routes.activeOnly.contains(path) ||
          const {Routes.account, Routes.editProfile, Routes.deleteAccount}
              .contains(path);
    case UserStatus.pendingApproval:
      return const {
        Routes.pendingApproval,
        Routes.account,
        Routes.editProfile,
        Routes.deleteAccount
      }.contains(path);
    case UserStatus.pendingEmail:
    case UserStatus.suspended:
    case UserStatus.deletionPending:
    case UserStatus.deleted:
      return false;
  }
}

/// The single source of truth for navigation: returns the location to redirect to, or null to stay.
/// Pure function, so every rule is covered by plain unit tests.
String? computeRedirect({
  required SessionState session,
  required bool onboardingSeen,
  required String location,
}) {
  final path = Uri.parse(location).path;
  switch (session) {
    case SessionBooting():
    case SessionBootFailed():
      return path == Routes.splash ? null : Routes.splash;
    case SessionSignedOut():
      final landing = onboardingSeen ? Routes.login : Routes.onboarding;
      if (path == Routes.splash) return landing;
      return Routes.publicPaths.contains(path) ? null : landing;
    case SessionSignedIn(:final user):
      if (_allowed(user, path)) return null;
      final home = homeFor(user);
      return home == path
          ? null
          : home; // never redirect to where we already are
  }
}
