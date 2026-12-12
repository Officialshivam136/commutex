import 'vehicle.dart';

/// Client-side mirror of the server's vehicle rules, for instant feedback. The server and the database
/// enforce them independently; this is never the authority.
class VehicleRules {
  const VehicleRules._();

  static const maxVehicles = 5;
  static const carMaxPassengers = 6;

  static final _standard = RegExp(r'^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$');
  static final _bharat = RegExp(r'^\d{2}BH\d{4}[A-Z]{1,2}$');

  /// Upper-case, without spaces, dashes or dots: "ka 01-ab 1234" and "KA01AB1234" are the same plate.
  static String normalizeRegistration(String raw) =>
      raw.toUpperCase().replaceAll(RegExp(r'[\s\-.]'), '');

  static bool isValidRegistration(String normalized) =>
      _standard.hasMatch(normalized) || _bharat.hasMatch(normalized);

  static String? registrationError(String? raw) {
    final value = normalizeRegistration(raw ?? '');
    if (value.isEmpty) return 'Enter the registration number.';
    return isValidRegistration(value)
        ? null
        : 'Enter a valid Indian registration number, for example KA01AB1234.';
  }

  /// Passenger counts a driver may choose (besides themselves).
  static List<int> capacityChoices(VehicleCategory category) =>
      category == VehicleCategory.car
          ? [for (var i = 1; i <= carMaxPassengers; i++) i]
          : const [1];

  /// What the driver confirms by adding a vehicle. Plain language, and honest that CommuteX does not
  /// check any of it; this is not legal advice.
  static List<String> safetyRules(VehicleCategory category) {
    const common = [
      'I will follow traffic laws and drive safely.',
      'I understand CommuteX does not check these things. I am responsible for them.',
    ];
    return category == VehicleCategory.car
        ? const [
            'I hold a valid driving licence, and this vehicle\'s registration and insurance are valid.',
            'I will carry no more passengers than the number I entered, and everyone will wear a seat belt.',
            ...common,
          ]
        : const [
            'I hold a valid licence, and this vehicle\'s registration and insurance are valid.',
            'I will carry only one pillion passenger, and both of us will wear helmets.',
            ...common,
          ];
  }

  static String ineligibleMessage(IneligibleReason reason) {
    switch (reason) {
      case IneligibleReason.rejected:
        return 'Your company rejected this vehicle. Correct its details to have it reviewed again.';
      case IneligibleReason.twoWheelersDisabled:
        return "Bike pooling isn't enabled by your company, so this vehicle can't be used to offer rides.";
      case IneligibleReason.verificationRequired:
        return 'Your company needs to verify this vehicle before you can offer rides with it.';
      case IneligibleReason.insuranceExpired:
        return 'The insurance your company recorded for this vehicle has expired. Give your company the renewed policy so they can verify it again.';
    }
  }
}
