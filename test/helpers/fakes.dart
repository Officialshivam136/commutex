import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/auth/domain/auth_repository.dart';
import 'package:commutex/features/commute/domain/commute.dart';
import 'package:commutex/features/commute/domain/commute_repository.dart';
import 'package:commutex/features/company/domain/company.dart';
import 'package:commutex/features/company/domain/company_repository.dart';
import 'package:commutex/features/profile/domain/app_user.dart';
import 'package:commutex/features/profile/domain/photo_picker.dart';
import 'package:commutex/features/profile/domain/user_repository.dart';
import 'package:commutex/features/vehicles/domain/vehicle.dart';
import 'package:commutex/features/vehicles/domain/vehicle_repository.dart';
import 'package:dio/dio.dart';

// -- HTTP ---------------------------------------------------------------------------------------

typedef AdapterHandler = Future<ResponseBody> Function(RequestOptions options);

/// A scripted server. Every request is recorded in [requests].
class FakeHttpAdapter implements HttpClientAdapter {
  FakeHttpAdapter(this.handler);

  AdapterHandler handler;
  final List<RequestOptions> requests = [];

  /// The raw bytes of each request body, in the same order as [requests] (empty for body-less calls).
  /// This is what actually goes over the wire, which matters for uploads.
  final List<Uint8List> bodies = [];

  int count(String path) => requests.where((r) => r.path == path).length;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final body = BytesBuilder(copy: false);
    if (requestStream != null) {
      await for (final chunk in requestStream) {
        body.add(chunk);
      }
    }
    bodies.add(body.takeBytes());
    return handler(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody jsonBody(int status, Object? body) => ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );

/// A JSON response that also sets a cookie, as the server does on sign-in and sign-out.
ResponseBody jsonBodyWithCookie(int status, Object? body, String setCookie) =>
    ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
        'set-cookie': [setCookie],
      },
    );

ResponseBody emptyBody(int status) => ResponseBody.fromString('', status);

ResponseBody apiError(int status, String code, String message,
        {Object? fields}) =>
    jsonBody(status, {
      'error': {
        'code': code,
        'message': message,
        if (fields != null) 'fields': fields
      },
      'requestId': 'test-request',
    });

DioException connectionError(RequestOptions options) => DioException(
    requestOptions: options,
    type: DioExceptionType.connectionError,
    error: 'offline');

// -- Domain data ----------------------------------------------------------------------------------

Map<String, dynamic> userJson({
  String id = 'user-1',
  String email = 'priya@acme.test',
  String status = 'ACTIVE',
  bool emailVerified = true,
  bool companyApproved = true,
  String? approvalMethod = 'DOMAIN_EMAIL',
  String companyName = 'Acme',
  bool completed = true,
  String? fullName = 'Priya Sharma',
  String? commuteMode = 'BOTH',
  String? designation,
  String? phone,
  Map<String, String>? emergencyContact,
  String? deletionScheduledFor,
  String? avatarUrl,
  bool showPhoto = true,
}) =>
    {
      'id': id,
      'email': email,
      'role': 'EMPLOYEE',
      'status': status,
      'emailVerified': emailVerified,
      'companyApproved': companyApproved,
      'approvalMethod': approvalMethod,
      'company': {'id': 'company-1', 'name': companyName},
      'profile': {
        'fullName': completed ? fullName : null,
        'designation': designation,
        'commuteMode': completed ? commuteMode : null,
        'phone': phone,
        'photoUrl': avatarUrl,
        'showPhoto': showPhoto,
        'emergencyContact': emergencyContact,
        'completed': completed,
      },
      'deletionScheduledFor': deletionScheduledFor,
      'createdAt': '2026-11-18T00:00:00.000Z',
    };

AppUser buildUser({
  String status = 'ACTIVE',
  bool completed = true,
  bool companyApproved = true,
  String email = 'priya@acme.test',
  Map<String, String>? emergencyContact,
  String? deletionScheduledFor,
}) =>
    AppUser.fromJson(userJson(
      status: status,
      completed: completed,
      companyApproved: companyApproved,
      approvalMethod: companyApproved ? 'DOMAIN_EMAIL' : null,
      email: email,
      emergencyContact: emergencyContact,
      deletionScheduledFor: deletionScheduledFor,
    ));

// -- Repositories ---------------------------------------------------------------------------------

/// Configurable stand-in for the auth API. Set a `*Error` to make that call fail.
class FakeAuthRepository implements AuthRepository {
  AppUser? restoreResult;
  ApiException? restoreError;
  AppUser? loginResult;
  ApiException? loginError;
  AppUser? verifyResult;
  ApiException? verifyError;
  ApiException? registerError;
  ApiException? resendError;
  ApiException? forgotError;
  ApiException? resetError;
  final calls = <String>[];
  Map<String, String> lastArgs = {};

  @override
  Future<void> register(
      {required String email, required String password}) async {
    calls.add('register');
    lastArgs = {'email': email, 'password': password};
    if (registerError != null) throw registerError!;
  }

  @override
  Future<void> resendCode(String email) async {
    calls.add('resendCode');
    lastArgs = {'email': email};
    if (resendError != null) throw resendError!;
  }

  @override
  Future<AppUser> verifyEmail(
      {required String email, required String code}) async {
    calls.add('verifyEmail');
    lastArgs = {'email': email, 'code': code};
    if (verifyError != null) throw verifyError!;
    return verifyResult!;
  }

  @override
  Future<AppUser> login(
      {required String email, required String password}) async {
    calls.add('login');
    lastArgs = {'email': email, 'password': password};
    if (loginError != null) throw loginError!;
    return loginResult!;
  }

  @override
  Future<void> forgotPassword(String email) async {
    calls.add('forgotPassword');
    lastArgs = {'email': email};
    if (forgotError != null) throw forgotError!;
  }

  @override
  Future<void> resetPassword(
      {required String email,
      required String code,
      required String newPassword}) async {
    calls.add('resetPassword');
    lastArgs = {'email': email, 'code': code, 'newPassword': newPassword};
    if (resetError != null) throw resetError!;
  }

  @override
  Future<void> logout() async => calls.add('logout');

  @override
  Future<void> clearLocalSession() async => calls.add('clearLocalSession');

  @override
  Future<AppUser?> restoreSession() async {
    calls.add('restoreSession');
    if (restoreError != null) throw restoreError!;
    return restoreResult;
  }
}

class FakeUserRepository implements UserRepository {
  AppUser? meResult;
  ApiException? meError;
  AppUser? updateResult;
  ApiException? updateError;
  DateTime? deletionDate;
  ApiException? deletionError;
  AppUser? cancelResult;
  ApiException? cancelError;
  final calls = <String>[];
  ProfileUpdate? lastUpdate;
  String? lastPassword;
  AppUser? photoResult;
  ApiException? photoError;
  Uint8List? lastUploadBytes;
  String? lastUploadType;
  Uint8List? downloadResult;
  ApiException? downloadError;

  @override
  Future<AppUser> uploadPhoto(Uint8List bytes, String contentType) async {
    calls.add('uploadPhoto');
    lastUploadBytes = bytes;
    lastUploadType = contentType;
    if (photoError != null) throw photoError!;
    return photoResult!;
  }

  @override
  Future<AppUser> removePhoto() async {
    calls.add('removePhoto');
    if (photoError != null) throw photoError!;
    return photoResult!;
  }

  @override
  Future<Uint8List> downloadPhoto(String path) async {
    calls.add('downloadPhoto:$path');
    if (downloadError != null) throw downloadError!;
    return downloadResult ?? tinyPng;
  }

  @override
  Future<AppUser> me() async {
    calls.add('me');
    if (meError != null) throw meError!;
    return meResult!;
  }

  @override
  Future<AppUser> updateProfile(ProfileUpdate update) async {
    calls.add('updateProfile');
    lastUpdate = update;
    if (updateError != null) throw updateError!;
    return updateResult!;
  }

  @override
  Future<DateTime> requestDeletion({required String password}) async {
    calls.add('requestDeletion');
    lastPassword = password;
    if (deletionError != null) throw deletionError!;
    return deletionDate ?? DateTime(2026, 12, 1);
  }

  @override
  Future<AppUser> cancelDeletion() async {
    calls.add('cancelDeletion');
    if (cancelError != null) throw cancelError!;
    return cancelResult!;
  }
}

// -- Company, vehicles, commute, photos -----------------------------------------------------------

/// A valid 1x1 PNG, so photo code has real image bytes to work with.
final Uint8List tinyPng = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
);

Map<String, dynamic> companyJson({
  bool allowTwoWheelers = false,
  bool requireVehicleVerification = false,
  List<Map<String, dynamic>>? offices,
  List<Map<String, dynamic>>? zones,
}) =>
    {
      'id': 'company-1',
      'name': 'Acme',
      'policy': {
        'allowTwoWheelers': allowTwoWheelers,
        'requireVehicleVerification': requireVehicleVerification
      },
      'offices': offices ??
          [
            {
              'id': 'office-1',
              'name': 'Head Office',
              'address': '1 MG Road',
              'lat': 12.9716,
              'lng': 77.5946
            },
          ],
      'pickupZones': zones ??
          [
            {
              'id': 'zone-1',
              'name': 'Indiranagar',
              'lat': 12.9784,
              'lng': 77.6408
            },
            {
              'id': 'zone-2',
              'name': 'Koramangala',
              'lat': 12.9352,
              'lng': 77.6245
            },
          ],
    };

CompanyInfo buildCompany({
  bool allowTwoWheelers = false,
  bool requireVehicleVerification = false,
  List<Map<String, dynamic>>? offices,
  List<Map<String, dynamic>>? zones,
}) =>
    CompanyInfo.fromJson(companyJson(
      allowTwoWheelers: allowTwoWheelers,
      requireVehicleVerification: requireVehicleVerification,
      offices: offices,
      zones: zones,
    ));

Map<String, dynamic> vehicleJson({
  String id = 'veh-1',
  String category = 'CAR',
  String make = 'Maruti Suzuki',
  String model = 'Swift',
  String? color,
  String registrationNumber = 'KA01AB1234',
  int capacity = 3,
  String status = 'SELF_DECLARED',
  String? note,
  bool eligible = true,
  String? ineligibleReason,
  String? insuranceValidUntil,
}) =>
    {
      'id': id,
      'category': category,
      'make': make,
      'model': model,
      'color': color,
      'registrationNumber': registrationNumber,
      'passengerCapacity': capacity,
      'verificationStatus': status,
      'verificationNote': note,
      'eligibleForRides': eligible,
      'ineligibleReason': ineligibleReason,
      'insuranceValidUntil': insuranceValidUntil,
      'rulesAcceptedAt': '2026-11-18T05:00:00.000Z',
      'createdAt': '2026-11-18T05:00:00.000Z',
      'updatedAt': '2026-11-18T05:00:00.000Z',
    };

Vehicle buildVehicle({
  String id = 'veh-1',
  String category = 'CAR',
  String make = 'Maruti Suzuki',
  String model = 'Swift',
  String? color,
  String registrationNumber = 'KA01AB1234',
  int capacity = 3,
  String status = 'SELF_DECLARED',
  String? note,
  bool eligible = true,
  String? ineligibleReason,
  String? insuranceValidUntil,
}) =>
    Vehicle.fromJson(vehicleJson(
      id: id,
      category: category,
      make: make,
      model: model,
      color: color,
      registrationNumber: registrationNumber,
      capacity: capacity,
      status: status,
      note: note,
      eligible: eligible,
      ineligibleReason: ineligibleReason,
      insuranceValidUntil: insuranceValidUntil,
    ));

Map<String, dynamic> commuteJson({
  String direction = 'MORNING',
  String start = '08:30',
  String end = '09:15',
  List<int> weekdays = const [1, 2, 3, 4, 5],
  String vehiclePreference = 'ANY',
  int maxDetourMin = 10,
  bool paused = false,
  double? distanceKm = 5.0,
  String officeId = 'office-1',
  String officeName = 'Head Office',
  String zoneId = 'zone-1',
  String zoneName = 'Indiranagar',
}) =>
    {
      'direction': direction,
      'office': {'id': officeId, 'name': officeName},
      'zone': {'id': zoneId, 'name': zoneName},
      'startMin': parseClock(start),
      'endMin': parseClock(end),
      'weekdays': weekdays,
      'vehiclePreference': vehiclePreference,
      'maxDetourMin': maxDetourMin,
      'paused': paused,
      'approxDistanceKm': distanceKm,
    };

CommutePreference buildCommute({
  String direction = 'MORNING',
  String start = '08:30',
  String end = '09:15',
  List<int> weekdays = const [1, 2, 3, 4, 5],
  String vehiclePreference = 'ANY',
  int maxDetourMin = 10,
  bool paused = false,
  double? distanceKm = 5.0,
  String officeId = 'office-1',
  String officeName = 'Head Office',
  String zoneId = 'zone-1',
  String zoneName = 'Indiranagar',
}) =>
    CommutePreference.fromJson(commuteJson(
      direction: direction,
      start: start,
      end: end,
      weekdays: weekdays,
      vehiclePreference: vehiclePreference,
      maxDetourMin: maxDetourMin,
      paused: paused,
      distanceKm: distanceKm,
      officeId: officeId,
      officeName: officeName,
      zoneId: zoneId,
      zoneName: zoneName,
    ));

class FakeCompanyRepository implements CompanyRepository {
  FakeCompanyRepository([CompanyInfo? company])
      : company = company ?? buildCompany();

  CompanyInfo company;
  ApiException? error;
  int calls = 0;

  @override
  Future<CompanyInfo> mine() async {
    calls++;
    if (error != null) throw error!;
    return company;
  }
}

/// In-memory vehicles. Behaves like the server for what screens depend on (a change to identity
/// details resets verification); set a `*Error` to make that call fail.
class FakeVehicleRepository implements VehicleRepository {
  FakeVehicleRepository([List<Vehicle>? initial]) : vehicles = [...?initial];

  List<Vehicle> vehicles;
  ApiException? listError;
  ApiException? createError;
  ApiException? updateError;
  ApiException? deleteError;

  /// Complete it to let `list()` return, to observe loading states.
  Future<void>? listGate;
  final calls = <String>[];
  VehicleDraft? lastDraft;
  VehicleUpdate? lastUpdate;
  String? lastId;

  @override
  Future<List<Vehicle>> list() async {
    calls.add('list');
    if (listGate != null) await listGate;
    if (listError != null) throw listError!;
    return List.of(vehicles);
  }

  @override
  Future<Vehicle> create(VehicleDraft draft) async {
    calls.add('create');
    lastDraft = draft;
    if (createError != null) throw createError!;
    final v = buildVehicle(
      id: 'veh-${vehicles.length + 1}',
      category: draft.category.api,
      make: draft.make,
      model: draft.model,
      color: draft.color,
      registrationNumber: draft.registrationNumber,
      capacity: draft.passengerCapacity ?? 1,
    );
    vehicles.add(v);
    return v;
  }

  @override
  Future<Vehicle> update(String id, VehicleUpdate update) async {
    calls.add('update');
    lastId = id;
    lastUpdate = update;
    if (updateError != null) throw updateError!;
    final i = vehicles.indexWhere((v) => v.id == id);
    final old = vehicles[i];
    final identityChanged = update.make != null ||
        update.model != null ||
        update.registrationNumber != null ||
        update.passengerCapacity != null;
    vehicles[i] = buildVehicle(
      id: id,
      category: old.category.api,
      make: update.make ?? old.make,
      model: update.model ?? old.model,
      color: update.clearColor ? null : update.color ?? old.color,
      registrationNumber: update.registrationNumber ?? old.registrationNumber,
      capacity: update.passengerCapacity ?? old.passengerCapacity,
      status: identityChanged ? 'SELF_DECLARED' : old.verificationStatus.api,
      eligible: old.eligibleForRides,
      ineligibleReason: old.ineligibleReason?.api,
    );
    return vehicles[i];
  }

  @override
  Future<void> delete(String id) async {
    calls.add('delete');
    lastId = id;
    if (deleteError != null) throw deleteError!;
    vehicles.removeWhere((v) => v.id == id);
  }
}

class FakeCommuteRepository implements CommuteRepository {
  FakeCommuteRepository(
      [List<CommutePreference>? initial, CompanyInfo? company])
      : prefs = [...?initial],
        _company = company ?? buildCompany();

  final CompanyInfo _company;
  List<CommutePreference> prefs;
  ApiException? listError;
  ApiException? saveError;
  final calls = <String>[];
  CommuteDraft? lastDraft;
  bool? lastPaused;
  CommuteDirection? lastDirection;

  String _officeName(String id) =>
      _company.offices.firstWhere((o) => o.id == id).name;
  String _zoneName(String id) =>
      _company.pickupZones.firstWhere((z) => z.id == id).name;

  @override
  Future<List<CommutePreference>> list() async {
    calls.add('list');
    if (listError != null) throw listError!;
    return List.of(prefs);
  }

  @override
  Future<CommutePreference> save(CommuteDraft draft) async {
    calls.add('save');
    lastDraft = draft;
    lastDirection = draft.direction;
    if (saveError != null) throw saveError!;
    final p = buildCommute(
      direction: draft.direction.api,
      start: clockToApi(draft.startMin),
      end: clockToApi(draft.endMin),
      weekdays: draft.weekdays,
      vehiclePreference: draft.vehiclePreference.api,
      maxDetourMin: draft.maxDetourMin,
      officeId: draft.officeId,
      officeName: _officeName(draft.officeId),
      zoneId: draft.zoneId,
      zoneName: _zoneName(draft.zoneId),
    );
    prefs
      ..removeWhere((x) => x.direction == draft.direction)
      ..add(p);
    return p;
  }

  @override
  Future<CommutePreference> setPaused(
      CommuteDirection direction, bool paused) async {
    calls.add('setPaused');
    lastDirection = direction;
    lastPaused = paused;
    if (saveError != null) throw saveError!;
    final i = prefs.indexWhere((p) => p.direction == direction);
    final o = prefs[i];
    prefs[i] = buildCommute(
      direction: direction.api,
      start: clockToApi(o.startMin),
      end: clockToApi(o.endMin),
      weekdays: o.weekdays,
      vehiclePreference: o.vehiclePreference.api,
      maxDetourMin: o.maxDetourMin,
      paused: paused,
      officeId: o.officeId,
      officeName: o.officeName,
      zoneId: o.zoneId,
      zoneName: o.zoneName,
    );
    return prefs[i];
  }

  @override
  Future<void> delete(CommuteDirection direction) async {
    calls.add('delete');
    lastDirection = direction;
    if (saveError != null) throw saveError!;
    prefs.removeWhere((p) => p.direction == direction);
  }
}

class FakePhotoPicker implements PhotoPicker {
  PickedPhoto? next;
  Object? error;
  final sources = <PhotoSource>[];

  @override
  Future<PickedPhoto?> pick(PhotoSource source) async {
    sources.add(source);
    if (error != null) throw error!;
    return next;
  }
}
