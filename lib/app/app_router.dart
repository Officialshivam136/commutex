import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/design_system/design_system.dart';
import '../features/auth/presentation/forgot_password_screen.dart';
import '../features/auth/presentation/login_screen.dart';
import '../features/auth/presentation/onboarding_screen.dart';
import '../features/auth/presentation/register_screen.dart';
import '../features/auth/presentation/reset_password_screen.dart';
import '../features/auth/presentation/session_controller.dart';
import '../features/auth/presentation/splash_screen.dart';
import '../features/auth/presentation/verify_email_screen.dart';
import '../features/commute/domain/commute.dart';
import '../features/commute/presentation/commute_editor_screen.dart';
import '../features/commute/presentation/commute_screen.dart';
import '../features/home/presentation/home_screen.dart';
import '../features/legal/presentation/privacy_screen.dart';
import '../features/notifications/presentation/notifications_screen.dart';
import '../features/profile/presentation/account_screen.dart';
import '../features/rides/presentation/offer_ride_screen.dart';
import '../features/safety/presentation/emergency_screen.dart';
import '../features/safety/presentation/safety_screen.dart';
import '../features/rides/presentation/ride_detail_screen.dart';
import '../features/rides/presentation/rides_screen.dart';
import '../features/profile/presentation/deletion_pending_screen.dart';
import '../features/profile/presentation/delete_account_screen.dart';
import '../features/profile/presentation/edit_profile_screen.dart';
import '../features/profile/presentation/pending_approval_screen.dart';
import '../features/profile/presentation/profile_setup_screen.dart';
import '../features/vehicles/presentation/vehicle_form_screen.dart';
import '../features/vehicles/presentation/vehicles_screen.dart';
import 'route_guard.dart';
import 'routes.dart';

final routerProvider = Provider<GoRouter>((ref) {
  // Any change to the session or onboarding flag re-runs the redirect for the current location.
  final refresh = ValueNotifier<int>(0);
  ref.listen<SessionState>(
      sessionControllerProvider, (_, __) => refresh.value++);
  ref.listen<bool>(onboardingSeenProvider, (_, __) => refresh.value++);

  final router = GoRouter(
    initialLocation: Routes.splash,
    refreshListenable: refresh,
    redirect: (context, state) => computeRedirect(
      session: ref.read(sessionControllerProvider),
      onboardingSeen: ref.read(onboardingSeenProvider),
      location: state.uri.toString(),
    ),
    errorBuilder: (context, state) => const Scaffold(
      body: SafeArea(
          child: ErrorState(
              title: 'Page not found', message: "That page doesn't exist.")),
    ),
    routes: [
      GoRoute(path: Routes.splash, builder: (_, __) => const SplashScreen()),
      GoRoute(
          path: Routes.onboarding,
          builder: (_, __) => const OnboardingScreen()),
      GoRoute(path: Routes.login, builder: (_, __) => const LoginScreen()),
      GoRoute(
          path: Routes.register, builder: (_, __) => const RegisterScreen()),
      GoRoute(
        path: Routes.verifyEmail,
        builder: (_, state) =>
            VerifyEmailScreen(email: state.uri.queryParameters['email'] ?? ''),
      ),
      GoRoute(
          path: Routes.forgotPassword,
          builder: (_, __) => const ForgotPasswordScreen()),
      GoRoute(
        path: Routes.resetPassword,
        builder: (_, state) => ResetPasswordScreen(
            email: state.uri.queryParameters['email'] ?? ''),
      ),
      GoRoute(path: Routes.privacy, builder: (_, __) => const PrivacyScreen()),
      GoRoute(
          path: Routes.profileSetup,
          builder: (_, __) => const ProfileSetupScreen()),
      GoRoute(
          path: Routes.pendingApproval,
          builder: (_, __) => const PendingApprovalScreen()),
      GoRoute(
          path: Routes.deletionPending,
          builder: (_, __) => const DeletionPendingScreen()),
      GoRoute(path: Routes.home, builder: (_, __) => const HomeScreen()),
      GoRoute(path: Routes.account, builder: (_, __) => const AccountScreen()),
      GoRoute(
          path: Routes.editProfile,
          builder: (_, __) => const EditProfileScreen()),
      GoRoute(
          path: Routes.deleteAccount,
          builder: (_, __) => const DeleteAccountScreen()),
      GoRoute(
          path: Routes.vehicles, builder: (_, __) => const VehiclesScreen()),
      GoRoute(
          path: Routes.vehicleNew,
          builder: (_, __) => const VehicleFormScreen()),
      GoRoute(
        path: Routes.vehicleEdit,
        builder: (_, state) =>
            VehicleFormScreen(vehicleId: state.uri.queryParameters['id']),
      ),
      GoRoute(path: Routes.commute, builder: (_, __) => const CommuteScreen()),
      GoRoute(path: Routes.rides, builder: (_, __) => const RidesScreen()),
      GoRoute(
          path: Routes.notifications,
          builder: (_, __) => const NotificationsScreen()),
      GoRoute(path: Routes.safety, builder: (_, __) => const SafetyScreen()),
      GoRoute(
          path: Routes.emergency, builder: (_, __) => const EmergencyScreen()),
      GoRoute(
          path: Routes.rideOffer, builder: (_, __) => const OfferRideScreen()),
      GoRoute(
        path: Routes.ride,
        builder: (_, state) =>
            RideDetailScreen(rideId: state.uri.queryParameters['id'] ?? ''),
      ),
      GoRoute(
        path: Routes.commuteEdit,
        builder: (_, state) => CommuteEditorScreen(
          direction:
              CommuteDirection.parse(state.uri.queryParameters['direction']),
        ),
      ),
    ],
  );
  ref.onDispose(() {
    router.dispose();
    refresh.dispose();
  });
  return router;
});
