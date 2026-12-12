enum UserRole {
  employee('EMPLOYEE'),
  companyAdmin('COMPANY_ADMIN'),
  platformAdmin('PLATFORM_ADMIN');

  const UserRole(this.api);
  final String api;
  static UserRole parse(String? v) => UserRole.values
      .firstWhere((e) => e.api == v, orElse: () => UserRole.employee);
}

enum UserStatus {
  pendingEmail('PENDING_EMAIL'),
  pendingApproval('PENDING_APPROVAL'),
  active('ACTIVE'),
  suspended('SUSPENDED'),
  deletionPending('DELETION_PENDING'),
  deleted('DELETED');

  const UserStatus(this.api);
  final String api;
  static UserStatus parse(String? v) => UserStatus.values
      .firstWhere((e) => e.api == v, orElse: () => UserStatus.pendingEmail);
}

/// How the person takes part in pooling.
enum CommuteMode {
  driver(
      'DRIVER', 'Offer rides', 'I drive to the office and can take coworkers.'),
  passenger('PASSENGER', 'Find rides', 'I want to travel with a coworker.'),
  both('BOTH', 'Both', 'Sometimes I drive, sometimes I ride.');

  const CommuteMode(this.api, this.label, this.description);
  final String api;
  final String label;
  final String description;

  static CommuteMode? parse(String? v) {
    for (final m in CommuteMode.values) {
      if (m.api == v) return m;
    }
    return null;
  }
}

class EmergencyContact {
  const EmergencyContact({required this.name, required this.phone});
  final String name;
  final String phone;

  factory EmergencyContact.fromJson(Map<String, dynamic> j) =>
      EmergencyContact(name: j['name'] as String, phone: j['phone'] as String);

  Map<String, dynamic> toJson() => {'name': name, 'phone': phone};
}

class UserProfile {
  const UserProfile({
    this.fullName,
    this.designation,
    this.commuteMode,
    this.phone,
    this.avatarUrl,
    this.showPhoto = true,
    this.emergencyContact,
    this.completed = false,
  });

  final String? fullName;
  final String? designation;
  final CommuteMode? commuteMode;
  final String? phone;

  /// Path of the profile photo (the server's `photoUrl`), with a version for caching. Null if none.
  final String? avatarUrl;

  /// Whether coworkers may see the photo (the owner always can).
  final bool showPhoto;
  final EmergencyContact? emergencyContact;

  /// Server-computed: full name and commute mode are set.
  final bool completed;

  factory UserProfile.fromJson(Map<String, dynamic> j) => UserProfile(
        fullName: j['fullName'] as String?,
        designation: j['designation'] as String?,
        commuteMode: CommuteMode.parse(j['commuteMode'] as String?),
        phone: j['phone'] as String?,
        avatarUrl: j['photoUrl'] as String?,
        showPhoto: j['showPhoto'] as bool? ?? true,
        emergencyContact: j['emergencyContact'] == null
            ? null
            : EmergencyContact.fromJson(
                Map<String, dynamic>.from(j['emergencyContact'] as Map)),
        completed: j['completed'] as bool? ?? false,
      );
}

/// The signed-in person, as the server describes them.
class AppUser {
  const AppUser({
    required this.id,
    required this.email,
    required this.role,
    required this.status,
    required this.emailVerified,
    required this.companyApproved,
    required this.profile,
    this.companyName,
    this.deletionScheduledFor,
  });

  final String id;
  final String email;
  final UserRole role;
  final UserStatus status;

  /// They have proven control of their work mailbox.
  final bool emailVerified;

  /// Their company has accepted them as an employee. Only then may the UI say "verified employee".
  final bool companyApproved;
  final UserProfile profile;
  final String? companyName;
  final DateTime? deletionScheduledFor;

  String get displayName => profile.fullName ?? email.split('@').first;
  String get firstName => displayName.split(' ').first;

  factory AppUser.fromJson(Map<String, dynamic> j) {
    final company = j['company'];
    final deletion = j['deletionScheduledFor'] as String?;
    return AppUser(
      id: j['id'] as String,
      email: j['email'] as String,
      role: UserRole.parse(j['role'] as String?),
      status: UserStatus.parse(j['status'] as String?),
      emailVerified: j['emailVerified'] as bool? ?? false,
      companyApproved: j['companyApproved'] as bool? ?? false,
      profile:
          UserProfile.fromJson(Map<String, dynamic>.from(j['profile'] as Map)),
      companyName: company is Map ? company['name'] as String? : null,
      deletionScheduledFor:
          deletion == null ? null : DateTime.parse(deletion).toLocal(),
    );
  }
}

/// A partial profile change. Fields left null are not sent; the `clear*` flags send an explicit null.
class ProfileUpdate {
  const ProfileUpdate({
    this.fullName,
    this.designation,
    this.clearDesignation = false,
    this.commuteMode,
    this.phone,
    this.clearPhone = false,
    this.emergencyContact,
    this.clearEmergencyContact = false,
    this.showPhoto,
  });

  final bool? showPhoto;
  final String? fullName;
  final String? designation;
  final bool clearDesignation;
  final CommuteMode? commuteMode;
  final String? phone;
  final bool clearPhone;
  final EmergencyContact? emergencyContact;
  final bool clearEmergencyContact;

  Map<String, dynamic> toJson() => {
        if (fullName != null) 'fullName': fullName,
        if (clearDesignation)
          'designation': null
        else if (designation != null)
          'designation': designation,
        if (commuteMode != null) 'commuteMode': commuteMode!.api,
        if (clearPhone) 'phone': null else if (phone != null) 'phone': phone,
        if (clearEmergencyContact)
          'emergencyContact': null
        else if (emergencyContact != null)
          'emergencyContact': emergencyContact!.toJson(),
        if (showPhoto != null) 'showPhoto': showPhoto,
      };
}
