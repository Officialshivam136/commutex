import 'dart:async';

import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/commute/domain/commute.dart';
import 'package:commutex/features/live_location/domain/live_location.dart';
import 'package:commutex/features/live_location/domain/location_repository.dart';
import 'package:commutex/features/push/data/device_repository.dart';
import 'package:commutex/features/push/domain/push_service.dart';
import 'package:commutex/features/schedules/domain/schedule.dart';
import 'package:commutex/features/schedules/domain/schedule_repository.dart';

Map<String, dynamic> scheduleJson({
  String id = 'sch-1',
  String direction = 'MORNING',
  String time = '08:30',
  List<int> weekdays = const [1, 2, 3, 4, 5],
  int seats = 3,
  bool active = true,
  List<String> skipDates = const [],
  int? ridesCreated,
}) =>
    {
      'id': id,
      'direction': direction,
      'time': time,
      'weekdays': weekdays,
      'seats': seats,
      'vehicleId': 'veh-1',
      'office': {'id': 'office-1', 'name': 'Head Office'},
      'areas': [
        {'id': 'zone-1', 'name': 'Indiranagar'},
      ],
      'notes': null,
      'active': active,
      'skipDates': skipDates,
      if (ridesCreated != null) 'ridesCreated': ridesCreated,
    };

/// A scripted weekly-rides API.
class FakeScheduleRepository implements ScheduleRepository {
  FakeScheduleRepository([List<Map<String, dynamic>>? initial])
      : items = [...?initial];

  final List<Map<String, dynamic>> items;
  final calls = <String>[];
  final created = <ScheduleDraft>[];
  ApiException? actionError;

  void _maybeFail() {
    if (actionError != null) throw actionError!;
  }

  @override
  Future<List<Schedule>> list() async =>
      [for (final j in items) Schedule.fromJson(j)];

  @override
  Future<Schedule> create(ScheduleDraft draft) async {
    calls.add('create');
    _maybeFail();
    created.add(draft);
    final j = scheduleJson(
        id: 'sch-${created.length}',
        weekdays: draft.weekdays,
        seats: draft.seats,
        ridesCreated: 6);
    items.add(j);
    return Schedule.fromJson(j);
  }

  @override
  Future<Schedule> setActive(String id, {required bool active}) async {
    calls.add('active:$id:$active');
    _maybeFail();
    final i = items.indexWhere((j) => j['id'] == id);
    items[i] = {...items[i], 'active': active};
    return Schedule.fromJson(items[i]);
  }

  @override
  Future<Schedule> skip(String id, String date) async {
    calls.add('skip:$id:$date');
    _maybeFail();
    final i = items.indexWhere((j) => j['id'] == id);
    items[i] = {
      ...items[i],
      'skipDates': [...(items[i]['skipDates'] as List), date],
    };
    return Schedule.fromJson(items[i]);
  }

  @override
  Future<void> remove(String id) async {
    calls.add('remove:$id');
    _maybeFail();
    items.removeWhere((j) => j['id'] == id);
  }
}

/// A scripted live-location API.
class FakeLocationRepository implements LocationRepository {
  FakeLocationRepository({List<SharedLocation>? others})
      : othersNow = [...?others];

  List<SharedLocation> othersNow;
  final shared = <GeoFix>[];
  final stops = <String>[];
  ApiException? shareError;

  @override
  Future<void> share(String rideId, GeoFix at) async {
    if (shareError != null) throw shareError!;
    shared.add(at);
  }

  @override
  Future<void> stop(String rideId) async => stops.add(rideId);

  @override
  Future<List<SharedLocation>> others(String rideId) async => othersNow;
}

/// A phone GPS the test drives by hand.
class FakeLocationSource implements LocationSource {
  FakeLocationSource({this.permissionProblem});

  String? permissionProblem;
  final _controller = StreamController<GeoFix>.broadcast();
  int permissionAsks = 0;

  bool get listening => _controller.hasListener;
  void emit(double lat, double lng) =>
      _controller.add(GeoFix(lat: lat, lng: lng, accuracyM: 8));

  @override
  Future<String?> ensurePermission() async {
    permissionAsks++;
    return permissionProblem;
  }

  @override
  Stream<GeoFix> positions() => _controller.stream;
}

/// A push service the test drives by hand. Records what the app did with it.
class FakePushService implements PushService {
  FakePushService(
      {this.available = true,
      this.currentToken = 'fcm-token-for-this-phone-0001'});

  bool available;
  String? currentToken;
  int starts = 0;
  bool tokenDeleted = false;
  final _refresh = StreamController<String>.broadcast();
  final _opened = StreamController<String>.broadcast();
  final _arrived = StreamController<void>.broadcast();

  void refreshTo(String t) => _refresh.add(t);
  void tap(String link) => _opened.add(link);
  void arrive() => _arrived.add(null);

  @override
  Future<bool> start() async {
    starts++;
    return available;
  }

  @override
  Future<String?> token() async => currentToken;
  @override
  Stream<String> get tokenRefreshes => _refresh.stream;
  @override
  Stream<String> get openedLinks => _opened.stream;
  @override
  Stream<void> get arrivedWhileOpen => _arrived.stream;
  @override
  String get platform => 'android';
  @override
  Future<void> deleteToken() async => tokenDeleted = true;
}

/// Records what the app tells the server about this phone. `implements` the real class, so no network client is needed.
class FakeDeviceRepository implements DeviceRepository {
  final events = <String>[];
  ApiException? error;

  @override
  Future<void> register(String token, String platform) async {
    if (error != null) throw error!;
    events.add('register:$token:$platform');
  }

  @override
  Future<void> unregister(String token) async {
    if (error != null) throw error!;
    events.add('unregister:$token');
  }
}

/// Re-exported so tests need one import for direction names.
const morning = CommuteDirection.morning;
