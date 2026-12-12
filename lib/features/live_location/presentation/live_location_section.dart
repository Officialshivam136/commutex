import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/presentation/session_controller.dart';
import '../../rides/domain/ride.dart';
import '../domain/live_location.dart';
import '../domain/location_repository.dart';
import 'location_providers.dart';

/// Opens a position in the phone's maps app. A provider so tests can answer without one.
final mapOpenerProvider =
    Provider<Future<bool> Function(double lat, double lng)>((ref) {
  return (lat, lng) => launchUrl(
        Uri.parse(
            'https://www.google.com/maps/search/?api=1&query=${lat.toStringAsFixed(5)},${lng.toStringAsFixed(5)}'),
        mode: LaunchMode.externalApplication,
      );
});

/// Live location for one ride. Only for the people on the ride, only from 30 minutes before departure until 3 hours
/// after, only after they switch it on, and only while this screen is open: leaving it stops sharing and the server
/// deletes the saved position. Company admins cannot see it.
class LiveLocationSection extends ConsumerStatefulWidget {
  const LiveLocationSection(
      {super.key,
      required this.ride,
      this.pollEvery = const Duration(seconds: 20),
      this.sendEvery = const Duration(seconds: 30)});

  final Ride ride;
  final Duration pollEvery;
  final Duration sendEvery;

  @override
  ConsumerState<LiveLocationSection> createState() =>
      _LiveLocationSectionState();
}

class _LiveLocationSectionState extends ConsumerState<LiveLocationSection> {
  // Read now, not lazily: ref cannot be used for the first time inside dispose().
  late final LocationRepository _repo;
  StreamSubscription<GeoFix>? _sub;
  Timer? _poll;
  DateTime? _lastSent;
  bool _sharing = false;
  bool _starting = false;
  String? _error;

  bool get _eligible =>
      widget.ride.state != RideState.cancelled &&
      widget.ride.ratablePeople.isNotEmpty &&
      inShareWindow(widget.ride.departureAt, DateTime.now());

  @override
  void initState() {
    super.initState();
    _repo = ref.read(locationRepositoryProvider);
    _poll = Timer.periodic(widget.pollEvery, (_) {
      if (mounted && _eligible) {
        ref.invalidate(othersLocationsProvider(widget.ride.id));
      }
    });
  }

  @override
  void dispose() {
    _poll?.cancel();
    if (_sharing) {
      unawaited(_sub?.cancel());
      // Fire and forget: leaving the screen ends sharing and deletes the saved position.
      unawaited(_repo.stop(widget.ride.id).catchError((Object _) {}));
    }
    super.dispose();
  }

  Future<void> _start() async {
    setState(() {
      _starting = true;
      _error = null;
    });
    final source = ref.read(locationSourceProvider);
    final problem = await source.ensurePermission();
    if (!mounted) return;
    if (problem != null) {
      setState(() {
        _starting = false;
        _error = problem;
      });
      return;
    }
    _lastSent = null;
    _sub = source.positions().listen(_onFix, onError: (Object _) {
      if (mounted) _fail('Could not get your location.');
    });
    setState(() {
      _starting = false;
      _sharing = true;
    });
  }

  Future<void> _onFix(GeoFix fix) async {
    final now = DateTime.now();
    if (_lastSent != null && now.difference(_lastSent!) < widget.sendEvery) {
      return;
    }
    _lastSent = now;
    try {
      await _repo.share(widget.ride.id, fix);
    } on ApiException catch (e) {
      if (mounted) _fail(e.message);
    }
  }

  void _fail(String message) {
    unawaited(_sub?.cancel());
    _sub = null;
    setState(() {
      _sharing = false;
      _error = message;
    });
  }

  Future<void> _stop() async {
    unawaited(_sub?.cancel());
    _sub = null;
    setState(() => _sharing = false);
    try {
      await _repo.stop(widget.ride.id);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!_eligible) return const SizedBox.shrink();
    final text = Theme.of(context).textTheme;
    final c = context.colors;
    final others =
        ref.watch(othersLocationsProvider(widget.ride.id)).valueOrNull ??
            const <SharedLocation>[];
    final session = ref.watch(sessionControllerProvider);
    final me = session is SessionSignedIn ? session.user.id : null;
    final shown = [
      for (final o in others)
        if (o.userId != me) o
    ];

    return AppCard(
      key: const Key('live-location'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            const Icon(Icons.location_on_outlined, size: 20),
            const SizedBox(width: Space.sm),
            Text('Live location', style: text.titleSmall),
          ]),
          const SizedBox(height: Space.sm),
          Text(
            'Share where you are with the people on this ride only, until 3 hours after departure. It stops when you leave this screen or press Stop, and the saved position is deleted. Your company admins cannot see it.',
            style: text.bodySmall,
          ),
          if (_error != null) ...[
            const SizedBox(height: Space.sm),
            InlineBanner(_error!, tone: BannerTone.error)
          ],
          const SizedBox(height: Space.md),
          if (_sharing)
            Row(children: [
              Expanded(
                  child: Text('Sharing your location…',
                      key: const Key('sharing-status'),
                      style: text.bodyMedium!.copyWith(color: c.success))),
              OutlinedButton(
                  key: const Key('stop-sharing'),
                  onPressed: _stop,
                  child: const Text('Stop sharing')),
            ])
          else
            OutlinedButton.icon(
              key: const Key('start-sharing'),
              onPressed: _starting ? null : _start,
              icon: const Icon(Icons.my_location),
              label: const Text('Share my location for this ride'),
            ),
          const SizedBox(height: Space.md),
          if (shown.isEmpty)
            Text('No one else on this ride is sharing right now.',
                style: text.bodySmall)
          else
            for (final o in shown)
              ListTile(
                key: Key('location-${o.userId}'),
                contentPadding: EdgeInsets.zero,
                title: Text(o.name),
                subtitle: Text('Updated ${_ago(o.updatedAt)}'),
                trailing: TextButton(
                    onPressed: () => ref.read(mapOpenerProvider)(o.lat, o.lng),
                    child: const Text('Open in Maps')),
              ),
        ],
      ),
    );
  }

  static String _ago(DateTime t) {
    final m = DateTime.now().difference(t).inMinutes;
    return m < 1 ? 'just now' : '$m min ago';
  }
}
