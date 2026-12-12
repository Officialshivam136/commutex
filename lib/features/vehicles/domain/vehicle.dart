enum VehicleCategory {
  car('CAR', 'Car'),
  twoWheeler('TWO_WHEELER', 'Two-wheeler');

  const VehicleCategory(this.api, this.label);
  final String api;
  final String label;

  static VehicleCategory parse(String? v) => VehicleCategory.values
      .firstWhere((e) => e.api == v, orElse: () => VehicleCategory.car);
}

/// What is actually known about a vehicle. "Verified" means a company admin checked the registration
/// details; it is not a background check, and the UI must never imply one.
enum VerificationStatus {
  selfDeclared('SELF_DECLARED'),
  verified('VERIFIED'),
  rejected('REJECTED');

  const VerificationStatus(this.api);
  final String api;

  static VerificationStatus parse(String? v) =>
      VerificationStatus.values.firstWhere((e) => e.api == v,
          orElse: () => VerificationStatus.selfDeclared);
}

enum IneligibleReason {
  rejected('REJECTED'),
  twoWheelersDisabled('TWO_WHEELERS_DISABLED'),
  verificationRequired('VERIFICATION_REQUIRED'),
  insuranceExpired('INSURANCE_EXPIRED');

  const IneligibleReason(this.api);
  final String api;

  static IneligibleReason? parse(String? v) {
    for (final r in IneligibleReason.values) {
      if (r.api == v) return r;
    }
    return null;
  }
}

class Vehicle {
  const Vehicle({
    required this.id,
    required this.category,
    required this.make,
    required this.model,
    required this.registrationNumber,
    required this.passengerCapacity,
    required this.verificationStatus,
    required this.eligibleForRides,
    this.color,
    this.verificationNote,
    this.ineligibleReason,
    this.insuranceValidUntil,
    this.rulesAcceptedAt,
  });

  final String id;
  final VehicleCategory category;
  final String make;
  final String model;
  final String? color;
  final String registrationNumber;

  /// Passengers besides the driver.
  final int passengerCapacity;
  final VerificationStatus verificationStatus;
  final String? verificationNote;

  /// May this vehicle be used to offer rides under the company's current policy?
  final bool eligibleForRides;
  final IneligibleReason? ineligibleReason;

  /// Last valid day of the insurance the company recorded when it verified the vehicle (YYYY-MM-DD).
  final String? insuranceValidUntil;
  final DateTime? rulesAcceptedAt;

  String get title => '$make $model';

  factory Vehicle.fromJson(Map<String, dynamic> j) {
    final accepted = j['rulesAcceptedAt'] as String?;
    return Vehicle(
      id: j['id'] as String,
      category: VehicleCategory.parse(j['category'] as String?),
      make: j['make'] as String,
      model: j['model'] as String,
      color: j['color'] as String?,
      registrationNumber: j['registrationNumber'] as String,
      passengerCapacity: (j['passengerCapacity'] as num).toInt(),
      verificationStatus:
          VerificationStatus.parse(j['verificationStatus'] as String?),
      verificationNote: j['verificationNote'] as String?,
      eligibleForRides: j['eligibleForRides'] as bool? ?? true,
      ineligibleReason:
          IneligibleReason.parse(j['ineligibleReason'] as String?),
      insuranceValidUntil: j['insuranceValidUntil'] as String?,
      rulesAcceptedAt:
          accepted == null ? null : DateTime.parse(accepted).toLocal(),
    );
  }
}

/// A new vehicle. The owner must accept the safety rules; the server records when.
class VehicleDraft {
  const VehicleDraft({
    required this.category,
    required this.make,
    required this.model,
    required this.registrationNumber,
    required this.acceptSafetyRules,
    this.color,
    this.passengerCapacity,
  });

  final VehicleCategory category;
  final String make;
  final String model;
  final String? color;
  final String registrationNumber;

  /// Required for cars. A two-wheeler always carries exactly one pillion rider.
  final int? passengerCapacity;
  final bool acceptSafetyRules;

  Map<String, dynamic> toJson() => {
        'category': category.api,
        'make': make,
        'model': model,
        if (color != null && color!.isNotEmpty) 'color': color,
        'registrationNumber': registrationNumber,
        // The server requires a number; a two-wheeler always carries exactly one pillion rider.
        'passengerCapacity': category == VehicleCategory.twoWheeler
            ? 1
            : (passengerCapacity ?? 1),
        'acceptSafetyRules': acceptSafetyRules,
      };
}

/// A partial change. Fields left null are not sent; [clearColor] sends an explicit null.
class VehicleUpdate {
  const VehicleUpdate({
    this.make,
    this.model,
    this.color,
    this.clearColor = false,
    this.registrationNumber,
    this.passengerCapacity,
  });

  final String? make;
  final String? model;
  final String? color;
  final bool clearColor;
  final String? registrationNumber;
  final int? passengerCapacity;

  Map<String, dynamic> toJson() => {
        if (make != null) 'make': make,
        if (model != null) 'model': model,
        if (clearColor) 'color': null else if (color != null) 'color': color,
        if (registrationNumber != null)
          'registrationNumber': registrationNumber,
        if (passengerCapacity != null) 'passengerCapacity': passengerCapacity,
      };
}
