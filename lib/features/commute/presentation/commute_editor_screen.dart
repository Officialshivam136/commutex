import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/presentation/session_controller.dart';
import '../../company/domain/company.dart';
import '../../company/presentation/company_providers.dart';
import '../../profile/domain/app_user.dart';
import '../domain/commute.dart';
import '../domain/commute_format.dart';
import 'commute_providers.dart';

/// Set up or change one direction of the commute.
class CommuteEditorScreen extends ConsumerWidget {
  const CommuteEditorScreen({super.key, required this.direction});

  final CommuteDirection direction;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final company = ref.watch(companyProvider);
    final prefs = ref.watch(commutePreferencesProvider);

    Widget shell(Widget body) => Scaffold(
        appBar: AppBar(title: Text('${direction.label} commute')),
        body: SafeArea(child: body));

    return company.when(
      loading: () => shell(const Center(child: CircularProgressIndicator())),
      error: (e, _) => shell(ErrorState(
        message: e is ApiException ? e.message : 'Could not load your company.',
        onRetry: () => ref.invalidate(companyProvider),
      )),
      data: (info) {
        if (!info.readyForCommutes) {
          return shell(const EmptyState(
            icon: Icons.apartment_outlined,
            title: 'Not available yet',
            message:
                "Your company hasn't set up an office and pickup areas yet. Ask your company admin.",
          ));
        }
        return prefs.when(
          loading: () =>
              shell(const Center(child: CircularProgressIndicator())),
          error: (e, _) => shell(ErrorState(
            message:
                e is ApiException ? e.message : 'Could not load your commute.',
            onRetry: () => ref.invalidate(commutePreferencesProvider),
          )),
          data: (list) {
            CommutePreference? existing;
            for (final p in list) {
              if (p.direction == direction) existing = p;
            }
            return _EditorForm(
                direction: direction, company: info, existing: existing);
          },
        );
      },
    );
  }
}

class _EditorForm extends ConsumerStatefulWidget {
  const _EditorForm(
      {required this.direction, required this.company, required this.existing});

  final CommuteDirection direction;
  final CompanyInfo company;
  final CommutePreference? existing;

  @override
  ConsumerState<_EditorForm> createState() => _EditorFormState();
}

class _EditorFormState extends ConsumerState<_EditorForm> {
  late String _officeId =
      widget.existing?.officeId ?? widget.company.offices.first.id;
  late String? _zoneId = widget.existing?.zoneId;
  late int _start = widget.existing?.startMin ??
      (widget.direction == CommuteDirection.morning
          ? 8 * 60 + 30
          : 17 * 60 + 30);
  late int _end = widget.existing?.endMin ??
      (widget.direction == CommuteDirection.morning
          ? 9 * 60 + 30
          : 18 * 60 + 30);
  late final Set<int> _days = {
    ...(widget.existing?.weekdays ?? const [1, 2, 3, 4, 5])
  };
  late VehiclePreference _vehicle =
      widget.existing?.vehiclePreference ?? VehiclePreference.any;
  late int _detour = widget.existing?.maxDetourMin ?? 10;

  bool _busy = false;
  bool _submitted = false;
  String? _banner;
  Map<String, String> _serverErrors = {};

  bool get _editing => widget.existing != null;
  bool get _morning => widget.direction == CommuteDirection.morning;

  String? get _zoneError =>
      _serverErrors['zoneId'] ??
      (_submitted && _zoneId == null ? 'Choose your area.' : null);
  String? get _windowError {
    if (_serverErrors['window'] != null) return _serverErrors['window'];
    final length = _end - _start;
    if (!_submitted && length >= 15 && length <= 180) return null;
    if (length < 15) {
      return 'Leave a window of at least 15 minutes (the end must be after the start).';
    }
    if (length > 180) return 'Keep the window to 3 hours or less.';
    return null;
  }

  String? get _daysError =>
      _serverErrors['weekdays'] ??
      (_submitted && _days.isEmpty ? 'Pick at least one day.' : null);

  bool get _valid =>
      _zoneId != null &&
      _days.isNotEmpty &&
      _end - _start >= 15 &&
      _end - _start <= 180;

  Future<void> _pickTime(bool start) async {
    final chooser = ref.read(timeChooserProvider);
    final picked = await chooser(context, start ? _start : _end);
    if (picked == null || !mounted) return;
    setState(() {
      if (start) {
        _start = picked;
        // Keep a sensible window: move the end along with the start if they now collide.
        if (_end - _start < 15) _end = (_start + 60).clamp(0, 1439);
      } else {
        _end = picked;
      }
      _serverErrors.remove('departureEnd');
      _serverErrors.remove('departureStart');
    });
  }

  Future<void> _save() async {
    setState(() {
      _submitted = true;
      _banner = null;
      _serverErrors = {};
    });
    if (!_valid) return;

    setState(() => _busy = true);
    final repo = ref.read(commuteRepositoryProvider);
    final days = (_days.toList()..sort());
    try {
      await repo.save(CommuteDraft(
        direction: widget.direction,
        officeId: _officeId,
        zoneId: _zoneId!,
        startMin: _start,
        endMin: _end,
        weekdays: days,
        vehiclePreference: _vehicle,
        maxDetourMin: _detour,
      ));
      ref.invalidate(commutePreferencesProvider);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('${widget.direction.label} commute saved.')));
      if (context.canPop()) context.pop();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        if (e.fieldErrors.isNotEmpty) {
          _serverErrors = {
            for (final f in e.fieldErrors) f.field: f.messages.first
          };
        } else {
          _banner = e.message;
        }
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _remove() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(
            'Remove your ${widget.direction.label.toLowerCase()} commute?'),
        content: const Text('You can set it up again at any time.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(c, false),
              child: const Text('Keep')),
          FilledButton(
              onPressed: () => Navigator.pop(c, true),
              child: const Text('Remove')),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _busy = true);
    try {
      await ref.read(commuteRepositoryProvider).delete(widget.direction);
      ref.invalidate(commutePreferencesProvider);
      if (mounted && context.canPop()) context.pop();
    } on ApiException catch (e) {
      if (mounted) setState(() => _banner = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final c = context.colors;
    final session = ref.watch(sessionControllerProvider);
    final mode =
        session is SessionSignedIn ? session.user.profile.commuteMode : null;
    final drives = mode == CommuteMode.driver || mode == CommuteMode.both;
    final allowBikes = widget.company.policy.allowTwoWheelers;

    return FormPage(
      title: '${widget.direction.label} commute',
      showBack: true,
      children: [
        Text(widget.direction.subtitle,
            style: text.bodyMedium!.copyWith(color: c.textMuted)),
        const SizedBox(height: Space.lg),
        if (_banner != null) ...[
          InlineBanner(_banner!, tone: BannerTone.error),
          const SizedBox(height: Space.lg)
        ],
        if (widget.company.offices.length == 1)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.apartment_outlined),
            title: const Text('Office'),
            subtitle: Text(widget.company.offices.first.name),
          )
        else
          DropdownButtonFormField<String>(
            key: const Key('commute-office'),
            initialValue: _officeId,
            decoration: InputDecoration(
                labelText: 'Office', errorText: _serverErrors['officeId']),
            items: [
              for (final o in widget.company.offices)
                DropdownMenuItem(value: o.id, child: Text(o.name))
            ],
            onChanged: _busy
                ? null
                : (v) => setState(() => _officeId = v ?? _officeId),
          ),
        const SizedBox(height: Space.lg),
        DropdownButtonFormField<String>(
          key: const Key('commute-zone'),
          initialValue: _zoneId,
          hint: const Text('Choose an area'),
          decoration: InputDecoration(
            labelText: _morning
                ? 'Where do you start?'
                : 'Where do you get dropped off?',
            helperText: 'Pick a neighbourhood, not an address.',
            errorText: _zoneError,
          ),
          items: [
            for (final z in widget.company.pickupZones)
              DropdownMenuItem(value: z.id, child: Text(z.name))
          ],
          onChanged: _busy
              ? null
              : (v) => setState(() {
                    _zoneId = v;
                    _serverErrors.remove('zoneId');
                  }),
        ),
        const SizedBox(height: Space.xl),
        Text(
            _morning
                ? 'When can you leave home?'
                : 'When can you leave the office?',
            style: text.titleSmall),
        const SizedBox(height: Space.sm),
        Row(
          children: [
            Expanded(
                child: _TimeTile(
                    key: const Key('commute-start'),
                    label: 'Earliest',
                    minutes: _start,
                    enabled: !_busy,
                    onTap: () => _pickTime(true))),
            const SizedBox(width: Space.md),
            Expanded(
                child: _TimeTile(
                    key: const Key('commute-end'),
                    label: 'Latest',
                    minutes: _end,
                    enabled: !_busy,
                    onTap: () => _pickTime(false))),
          ],
        ),
        if (_windowError != null)
          Padding(
            padding: const EdgeInsets.only(top: Space.sm),
            child: Text(_windowError!,
                style: text.bodySmall!.copyWith(color: c.danger)),
          )
        else
          Padding(
            padding: const EdgeInsets.only(top: Space.sm),
            child: Text('Times are in India Standard Time.',
                style: text.bodySmall),
          ),
        const SizedBox(height: Space.xl),
        Text('Which days?', style: text.titleSmall),
        const SizedBox(height: Space.sm),
        Wrap(
          spacing: Space.sm,
          children: [
            for (var d = 1; d <= 7; d++)
              FilterChip(
                key: Key('commute-day-$d'),
                label: Text(dayName(d)),
                selected: _days.contains(d),
                onSelected: _busy
                    ? null
                    : (on) => setState(() {
                          on ? _days.add(d) : _days.remove(d);
                          _serverErrors.remove('weekdays');
                        }),
              ),
          ],
        ),
        if (_daysError != null)
          Padding(
            padding: const EdgeInsets.only(top: Space.sm),
            child: Text(_daysError!,
                style: text.bodySmall!.copyWith(color: c.danger)),
          ),
        const SizedBox(height: Space.xl),
        Text('Vehicle preference', style: text.titleSmall),
        const SizedBox(height: Space.sm),
        SegmentedButton<VehiclePreference>(
          showSelectedIcon: false,
          segments: [
            const ButtonSegment(
                value: VehiclePreference.any, label: Text('Any')),
            const ButtonSegment(
                value: VehiclePreference.car, label: Text('Car')),
            ButtonSegment(
                value: VehiclePreference.twoWheeler,
                label: const Text('Bike'),
                enabled: allowBikes),
          ],
          selected: {_vehicle},
          onSelectionChanged: _busy
              ? null
              : (s) => setState(() {
                    _vehicle = s.first;
                    _serverErrors.remove('vehiclePreference');
                  }),
        ),
        if (!allowBikes)
          Padding(
            padding: const EdgeInsets.only(top: Space.sm),
            child: Text("Bike pooling isn't enabled by your company yet.",
                style: text.bodySmall),
          ),
        if (_serverErrors['vehiclePreference'] != null)
          Text(_serverErrors['vehiclePreference']!,
              style: text.bodySmall!.copyWith(color: c.danger)),
        if (drives) ...[
          const SizedBox(height: Space.xl),
          Text('Longest detour you would accept: $_detour min',
              style: text.titleSmall),
          Text('How far out of your way you will go to pick someone up.',
              style: text.bodySmall),
          Slider(
            key: const Key('commute-detour'),
            value: _detour.toDouble(),
            min: 0,
            max: 30,
            divisions: 6,
            label: '$_detour min',
            onChanged:
                _busy ? null : (v) => setState(() => _detour = v.round()),
          ),
        ],
        const SizedBox(height: Space.xxl),
        AppButton(
            label: _editing ? 'Save changes' : 'Save commute',
            loading: _busy,
            onPressed: _save),
        if (_editing) ...[
          const SizedBox(height: Space.sm),
          AppButton(
              label: 'Remove this commute',
              kind: AppButtonKind.ghost,
              onPressed: _busy ? null : _remove),
        ],
      ],
    );
  }
}

class _TimeTile extends StatelessWidget {
  const _TimeTile(
      {super.key,
      required this.label,
      required this.minutes,
      required this.onTap,
      required this.enabled});

  final String label;
  final int minutes;
  final VoidCallback onTap;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final c = context.colors;
    return Semantics(
      button: true,
      label: '$label time, ${formatClock(minutes)}',
      child: ExcludeSemantics(
        child: AppCard(
          onTap: enabled ? onTap : null,
          padding: const EdgeInsets.symmetric(
              horizontal: Space.lg, vertical: Space.md),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label,
                  style: text.labelMedium!.copyWith(color: c.textMuted)),
              const SizedBox(height: 2),
              Text(formatClock(minutes), style: text.titleMedium),
            ],
          ),
        ),
      ),
    );
  }
}
