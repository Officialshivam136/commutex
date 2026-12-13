import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../commute/domain/commute.dart';
import '../../commute/domain/commute_format.dart';
import '../../commute/presentation/commute_providers.dart';
import '../../company/domain/company.dart';
import '../../company/presentation/company_providers.dart';
import '../../schedules/domain/schedule.dart';
import '../../schedules/presentation/schedule_providers.dart';
import '../../vehicles/domain/vehicle.dart';
import '../../vehicles/presentation/vehicle_providers.dart';
import '../domain/ride.dart';
import 'ride_providers.dart';

/// Rides can be offered up to this many days ahead (the server enforces its own limit, 30).
const _daysAhead = 7;
const _maxAreas = 4;

class OfferRideScreen extends ConsumerWidget {
  const OfferRideScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final company = ref.watch(companyProvider);
    final vehicles = ref.watch(vehiclesProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Offer a ride')),
      body: SafeArea(
        child: Align(
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: switch ((company, vehicles)) {
              (AsyncError(:final error), _) ||
              (_, AsyncError(:final error)) =>
                ErrorState(
                  message: error is ApiException
                      ? error.message
                      : 'Could not load your details.',
                  onRetry: () {
                    ref.invalidate(companyProvider);
                    ref.invalidate(vehiclesProvider);
                  },
                ),
              (AsyncData(value: final co), AsyncData(value: final list)) =>
                _Form(company: co, vehicles: list),
              _ => ListView(
                  padding: const EdgeInsets.all(Space.xl),
                  children: [Skeleton.card(height: 200)]),
            },
          ),
        ),
      ),
    );
  }
}

class _Form extends ConsumerStatefulWidget {
  const _Form({required this.company, required this.vehicles});

  final CompanyInfo company;
  final List<Vehicle> vehicles;

  @override
  ConsumerState<_Form> createState() => _FormState();
}

class _FormState extends ConsumerState<_Form> {
  CommuteDirection _direction = CommuteDirection.morning;
  late String _officeId = widget.company.offices.first.id;
  late String? _vehicleId = _eligible.isEmpty ? null : _eligible.first.id;
  int _dayOffset = 1;

  /// Departure time for each direction, so switching never leaves an evening ride at a morning hour, and a time
  /// already picked for one direction is still there when switching back. Same defaults as the commute editor.
  final _times = {
    CommuteDirection.morning: 8 * 60 + 30,
    CommuteDirection.evening: 17 * 60 + 30,
  };
  int get _time => _times[_direction]!;
  int _seats = 1;
  final _zones = <String>{};
  final _notes = TextEditingController();
  bool _weekly = false;
  late final Set<int> _weekdays = {1, 2, 3, 4, 5};
  bool _busy = false;
  bool _submitted = false;
  String? _banner;
  Map<String, String> _serverErrors = {};

  List<Vehicle> get _eligible => [
        for (final v in widget.vehicles)
          if (v.eligibleForRides) v
      ];
  Vehicle? get _vehicle =>
      _eligible.where((v) => v.id == _vehicleId).firstOrNull;

  @override
  void initState() {
    super.initState();
    _seats = _vehicle?.passengerCapacity ?? 1;
  }

  @override
  void dispose() {
    _notes.dispose();
    super.dispose();
  }

  /// The India calendar day [_dayOffset] days from today.
  DateTime get _day => _dayFor(_dayOffset);

  Future<void> _pickTime() async {
    final picked = await ref.read(timeChooserProvider)(context, _time);
    if (picked != null) setState(() => _times[_direction] = picked);
  }

  String? get _zonesError =>
      _serverErrors['zoneIds'] ??
      (_submitted && _zones.isEmpty ? 'Choose at least one area.' : null);

  Future<void> _submit() async {
    setState(() {
      _submitted = true;
      _banner = null;
      _serverErrors = {};
    });
    if (_zones.isEmpty || _vehicleId == null) return;
    if (_weekly && _weekdays.isEmpty) return;
    setState(() => _busy = true);
    final d = _day;
    try {
      if (_weekly) {
        final s =
            await ref.read(scheduleRepositoryProvider).create(ScheduleDraft(
                  direction: _direction,
                  officeId: _officeId,
                  vehicleId: _vehicleId!,
                  timeMinutes: _time,
                  weekdays: _weekdays.toList(),
                  seats: _seats,
                  zoneIds: _zones.toList(),
                  notes: _notes.text,
                ));
        refreshSchedules(ref);
        if (!mounted) return;
        final n = s.ridesCreated ?? 0;
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(n > 0
              ? 'Weekly ride saved. $n upcoming ${n == 1 ? 'ride is' : 'rides are'} open for requests.'
              : 'Weekly ride saved. Rides open up to two weeks ahead.'),
        ));
        context.pop();
        return;
      }
      final ride = await ref.read(rideRepositoryProvider).offer(RideDraft(
            direction: _direction,
            officeId: _officeId,
            vehicleId: _vehicleId!,
            departureAt: istInstant(d.year, d.month, d.day, _time),
            seats: _seats,
            zoneIds: _zones.toList(),
            notes: _notes.text,
          ));
      refreshRideLists(ref);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content:
              Text('Your ride is open. Coworkers can now ask for a seat.')));
      context.pushReplacement(
          Uri(path: Routes.ride, queryParameters: {'id': ride.id}).toString());
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        if (e.fieldErrors.isNotEmpty) {
          _serverErrors = {
            for (final f in e.fieldErrors) f.field: f.messages.first
          };
          _banner = e.message;
        } else {
          _banner = e.message;
        }
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final c = context.colors;
    final co = widget.company;
    final morning = _direction == CommuteDirection.morning;

    if (!co.readyForCommutes) {
      return const EmptyState(
        icon: Icons.apartment_outlined,
        title: 'Your company isn’t set up yet',
        message:
            'It needs an office and pickup areas before rides can be offered. Ask your company admin.',
      );
    }
    if (_eligible.isEmpty) {
      return EmptyState(
        icon: Icons.directions_car_outlined,
        title: widget.vehicles.isEmpty
            ? 'Add a vehicle first'
            : 'No vehicle can offer rides right now',
        message: widget.vehicles.isEmpty
            ? 'Rides are offered from a car or bike you have added.'
            : 'Your company’s policy does not allow your vehicle yet. Check its status.',
        actionLabel: widget.vehicles.isEmpty ? 'Add a vehicle' : 'My vehicles',
        onAction: () => context.push(
            widget.vehicles.isEmpty ? Routes.vehicleNew : Routes.vehicles),
      );
    }

    final maxSeats = _vehicle?.passengerCapacity ?? 1;
    return ListView(
      padding:
          const EdgeInsets.fromLTRB(Space.xl, Space.lg, Space.xl, Space.xxl),
      children: [
        if (_banner != null && _serverErrors.isEmpty) ...[
          InlineBanner(_banner!, tone: BannerTone.error),
          const SizedBox(height: Space.lg)
        ],
        SegmentedButton<CommuteDirection>(
          key: const Key('offer-direction'),
          segments: [
            for (final d in CommuteDirection.values)
              ButtonSegment(
                  value: d,
                  label: Text(d.label),
                  icon: Icon(d == CommuteDirection.morning
                      ? Icons.wb_sunny_outlined
                      : Icons.nights_stay_outlined))
          ],
          selected: {_direction},
          onSelectionChanged:
              _busy ? null : (s) => setState(() => _direction = s.first),
        ),
        const SizedBox(height: Space.xs),
        Text(morning ? 'Home to office' : 'Office to home',
            style: text.bodySmall),
        const SizedBox(height: Space.xl),
        if (co.offices.length > 1)
          DropdownButtonFormField<String>(
            key: const Key('offer-office'),
            initialValue: _officeId,
            decoration: InputDecoration(
                labelText: 'Office', errorText: _serverErrors['officeId']),
            isExpanded: true,
            items: [
              for (final o in co.offices)
                DropdownMenuItem(
                    value: o.id,
                    child: Text(o.name, overflow: TextOverflow.ellipsis))
            ],
            onChanged: _busy
                ? null
                : (v) => setState(() => _officeId = v ?? _officeId),
          )
        else
          ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.apartment_outlined),
              title: const Text('Office'),
              subtitle: Text(co.offices.first.name)),
        const SizedBox(height: Space.lg),
        DropdownButtonFormField<String>(
          key: const Key('offer-vehicle'),
          initialValue: _vehicleId,
          decoration: InputDecoration(
              labelText: 'Vehicle', errorText: _serverErrors['vehicleId']),
          isExpanded: true,
          items: [
            for (final v in _eligible)
              DropdownMenuItem(
                  value: v.id,
                  child: Text('${v.title} · ${v.registrationNumber}',
                      overflow: TextOverflow.ellipsis)),
          ],
          onChanged: _busy
              ? null
              : (v) => setState(() {
                    _vehicleId = v;
                    _seats = _seats.clamp(1, _vehicle?.passengerCapacity ?? 1);
                  }),
        ),
        const SizedBox(height: Space.xl),
        SwitchListTile(
          key: const Key('offer-weekly'),
          contentPadding: EdgeInsets.zero,
          title: const Text('Repeat every week'),
          subtitle: const Text(
              'We open each ride up to two weeks ahead. Pause, skip a day or stop from My rides.'),
          value: _weekly,
          onChanged: _busy ? null : (v) => setState(() => _weekly = v),
        ),
        const SizedBox(height: Space.md),
        if (_weekly) ...[
          Text('On these days', style: text.titleSmall),
          const SizedBox(height: Space.sm),
          Wrap(
            spacing: Space.sm,
            runSpacing: Space.sm,
            children: [
              for (var d = 1; d <= 7; d++)
                FilterChip(
                  key: Key('offer-weekday-$d'),
                  label: Text(dayName(d)),
                  selected: _weekdays.contains(d),
                  onSelected: _busy
                      ? null
                      : (on) => setState(
                          () => on ? _weekdays.add(d) : _weekdays.remove(d)),
                ),
            ],
          ),
          if (_submitted && _weekdays.isEmpty)
            Padding(
                padding: const EdgeInsets.only(top: Space.sm),
                child: Text('Choose at least one day.',
                    style: text.bodySmall!.copyWith(color: c.danger))),
        ] else ...[
          Text('Which day?', style: text.titleSmall),
          const SizedBox(height: Space.sm),
          Wrap(
            spacing: Space.sm,
            runSpacing: Space.sm,
            children: [
              for (var i = 0; i <= _daysAhead; i++)
                ChoiceChip(
                  key: Key('offer-day-$i'),
                  label: Text(rideDay(istInstant(_dayFor(i).year,
                      _dayFor(i).month, _dayFor(i).day, 12 * 60))),
                  selected: _dayOffset == i,
                  onSelected:
                      _busy ? null : (_) => setState(() => _dayOffset = i),
                ),
            ],
          ),
        ],
        const SizedBox(height: Space.xl),
        Text('When do you leave?', style: text.titleSmall),
        const SizedBox(height: Space.sm),
        AppCard(
          key: const Key('offer-time'),
          onTap: _busy ? null : _pickTime,
          padding: const EdgeInsets.symmetric(
              horizontal: Space.lg, vertical: Space.md),
          child: Row(children: [
            const Icon(Icons.schedule),
            const SizedBox(width: Space.md),
            Text(formatClock(_time), style: text.titleMedium),
            const Spacer(),
            Text('India time', style: text.bodySmall),
          ]),
        ),
        if (_serverErrors['departureAt'] != null)
          Padding(
              padding: const EdgeInsets.only(top: Space.sm),
              child: Text(_serverErrors['departureAt']!,
                  style: text.bodySmall!.copyWith(color: c.danger))),
        const SizedBox(height: Space.xl),
        Row(children: [
          Expanded(child: Text('Seats to offer', style: text.titleSmall)),
          IconButton(
              key: const Key('seats-minus'),
              onPressed:
                  _busy || _seats <= 1 ? null : () => setState(() => _seats--),
              icon: const Icon(Icons.remove_circle_outline)),
          Text('$_seats',
              key: const Key('seats-value'), style: text.titleMedium),
          IconButton(
              key: const Key('seats-plus'),
              onPressed: _busy || _seats >= maxSeats
                  ? null
                  : () => setState(() => _seats++),
              icon: const Icon(Icons.add_circle_outline)),
        ]),
        if (_serverErrors['seats'] != null)
          Text(_serverErrors['seats']!,
              style: text.bodySmall!.copyWith(color: c.danger)),
        const SizedBox(height: Space.xl),
        Text(
            morning
                ? 'Where can you pick people up?'
                : 'Where can you drop people off?',
            style: text.titleSmall),
        const SizedBox(height: Space.xs),
        Text(
            'Choose up to $_maxAreas areas along your way. Neighbourhoods only, never an address.',
            style: text.bodySmall),
        const SizedBox(height: Space.sm),
        Wrap(
          spacing: Space.sm,
          runSpacing: Space.sm,
          children: [
            for (final z in co.pickupZones)
              FilterChip(
                key: Key('offer-zone-${z.id}'),
                label: Text(z.name),
                selected: _zones.contains(z.id),
                onSelected: _busy
                    ? null
                    : (on) => setState(() {
                          if (on && _zones.length >= _maxAreas) return;
                          on ? _zones.add(z.id) : _zones.remove(z.id);
                          _serverErrors.remove('zoneIds');
                        }),
              ),
          ],
        ),
        if (_zonesError != null)
          Padding(
              padding: const EdgeInsets.only(top: Space.sm),
              child: Text(_zonesError!,
                  style: text.bodySmall!.copyWith(color: c.danger))),
        const SizedBox(height: Space.xl),
        AppTextField(
          fieldKey: const Key('offer-notes'),
          label: 'Note for riders (optional)',
          controller: _notes,
          maxLength: 140,
          hint: 'For example: leaving sharp at 8:30, AC on.',
          errorText: _serverErrors['notes'],
          enabled: !_busy,
        ),
        const SizedBox(height: Space.xl),
        AppButton(
            key: const Key('offer-submit'),
            label: _weekly ? 'Offer every week' : 'Offer this ride',
            loading: _busy,
            onPressed: _submit),
        const SizedBox(height: Space.md),
        Text(
          'Coworkers ask for a seat and you choose who rides with you. CommuteX does not collect or move any money.',
          style: text.bodySmall,
        ),
      ],
    );
  }

  DateTime _dayFor(int offset) {
    final today = inIndia(DateTime.now());
    return DateTime.utc(today.year, today.month, today.day + offset);
  }
}
