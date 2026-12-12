class Office {
  const Office(
      {required this.id,
      required this.name,
      required this.lat,
      required this.lng,
      this.address});

  final String id;
  final String name;
  final String? address;
  final double lat;
  final double lng;

  factory Office.fromJson(Map<String, dynamic> j) => Office(
        id: j['id'] as String,
        name: j['name'] as String,
        address: j['address'] as String?,
        lat: (j['lat'] as num).toDouble(),
        lng: (j['lng'] as num).toDouble(),
      );
}

/// A named neighbourhood a person starts from. Never an address.
class PickupZone {
  const PickupZone(
      {required this.id,
      required this.name,
      required this.lat,
      required this.lng});

  final String id;
  final String name;
  final double lat;
  final double lng;

  factory PickupZone.fromJson(Map<String, dynamic> j) => PickupZone(
        id: j['id'] as String,
        name: j['name'] as String,
        lat: (j['lat'] as num).toDouble(),
        lng: (j['lng'] as num).toDouble(),
      );
}

class CompanyPolicy {
  const CompanyPolicy(
      {required this.allowTwoWheelers,
      required this.requireVehicleVerification});

  /// Bike pooling is switched on for this company.
  final bool allowTwoWheelers;

  /// Only company-verified vehicles may be used to offer rides.
  final bool requireVehicleVerification;

  factory CompanyPolicy.fromJson(Map<String, dynamic> j) => CompanyPolicy(
        allowTwoWheelers: j['allowTwoWheelers'] as bool? ?? false,
        requireVehicleVerification:
            j['requireVehicleVerification'] as bool? ?? false,
      );
}

class CompanyInfo {
  const CompanyInfo({
    required this.id,
    required this.name,
    required this.policy,
    required this.offices,
    required this.pickupZones,
  });

  final String id;
  final String name;
  final CompanyPolicy policy;
  final List<Office> offices;
  final List<PickupZone> pickupZones;

  factory CompanyInfo.fromJson(Map<String, dynamic> j) => CompanyInfo(
        id: j['id'] as String,
        name: j['name'] as String,
        policy: CompanyPolicy.fromJson(
            Map<String, dynamic>.from(j['policy'] as Map)),
        offices: [
          for (final o in j['offices'] as List)
            Office.fromJson(Map<String, dynamic>.from(o as Map))
        ],
        pickupZones: [
          for (final z in j['pickupZones'] as List)
            PickupZone.fromJson(Map<String, dynamic>.from(z as Map))
        ],
      );

  /// Commutes cannot be set up until the company has defined at least one office and one pickup area.
  bool get readyForCommutes => offices.isNotEmpty && pickupZones.isNotEmpty;
}
