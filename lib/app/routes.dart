/// Every route in the app, in one place.
class Routes {
  const Routes._();

  static const splash = '/splash';
  static const onboarding = '/onboarding';
  static const login = '/login';
  static const register = '/register';
  static const verifyEmail = '/verify-email';
  static const forgotPassword = '/forgot-password';
  static const resetPassword = '/reset-password';
  static const privacy = '/privacy';

  static const profileSetup = '/profile-setup';
  static const pendingApproval = '/pending-approval';
  static const deletionPending = '/deletion-pending';
  static const home = '/home';
  static const account = '/account';
  static const editProfile = '/edit-profile';
  static const deleteAccount = '/delete-account';
  static const vehicles = '/vehicles';
  static const vehicleNew = '/vehicles/new';
  static const vehicleEdit = '/vehicles/edit';
  static const commute = '/commute';
  static const commuteEdit = '/commute/edit';
  static const rides = '/rides';
  static const ride = '/rides/ride';
  static const rideOffer = '/rides/offer';
  static const notifications = '/notifications';
  static const safety = '/safety';
  static const emergency = '/emergency';

  /// Reachable only by active users (pending users cannot offer or find rides).
  static const activeOnly = {
    home,
    vehicles,
    vehicleNew,
    vehicleEdit,
    commute,
    commuteEdit,
    rides,
    ride,
    rideOffer,
    notifications,
    safety,
    emergency
  };

  /// Reachable while signed out.
  static const publicPaths = {
    onboarding,
    login,
    register,
    verifyEmail,
    forgotPassword,
    resetPassword,
    privacy
  };

  /// Builds a location with the email carried as a query parameter (survives a web refresh).
  static String withEmail(String path, String email) =>
      Uri(path: path, queryParameters: {'email': email}).toString();
}
