import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/utils/validators.dart';
import '../../company/presentation/company_providers.dart';
import '../domain/vehicle.dart';
import '../domain/vehicle_rules.dart';
import 'vehicle_providers.dart';

/// Add a vehicle (when [vehicleId] is null) or edit one of mine.
class VehicleFormScreen extends ConsumerWidget {
  const VehicleFormScreen({super.key, this.vehicleId});

  final String? vehicleId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (vehicleId == null) return const _VehicleForm(vehicle: null);

    return ref.watch(vehiclesProvider).when(
          loading: () =>
              const Scaffold(body: Center(child: CircularProgressIndicator())),
          error: (e, _) => Scaffold(
            appBar: AppBar(),
            body: ErrorState(
              message: e is ApiException
                  ? e.message
                  : 'Could not load this vehicle.',
              onRetry: () => ref.invalidate(vehiclesProvider),
            ),
          ),
          data: (list) {
            final matches = list.where((v) => v.id == vehicleId);
            if (matches.isEmpty) {
              return Scaffold(
                appBar: AppBar(),
                body: const ErrorState(
                    title: 'Vehicle not found',
                    message: 'It may have been removed.'),
              );
            }
            return _VehicleForm(vehicle: matches.first);
          },
        );
  }
}

class _VehicleForm extends ConsumerStatefulWidget {
  const _VehicleForm({required this.vehicle});

  final Vehicle? vehicle;

  @override
  ConsumerState<_VehicleForm> createState() => _VehicleFormState();
}

class _VehicleFormState extends ConsumerState<_VehicleForm> {
  late final _make = TextEditingController(text: widget.vehicle?.make ?? '');
  late final _model = TextEditingController(text: widget.vehicle?.model ?? '');
  late final _color = TextEditingController(text: widget.vehicle?.color ?? '');
  late final _registration =
      TextEditingController(text: widget.vehicle?.registrationNumber ?? '');
  late VehicleCategory _category =
      widget.vehicle?.category ?? VehicleCategory.car;
  late int _capacity = widget.vehicle?.passengerCapacity ?? 3;

  bool _accepted = false;
  bool _busy = false;
  bool _submitted = false;
  String? _banner;
  Map<String, String> _serverErrors = {};

  bool get _editing => widget.vehicle != null;

  @override
  void dispose() {
    for (final c in [_make, _model, _color, _registration]) {
      c.dispose();
    }
    super.dispose();
  }

  String? _local(String key, String? Function() check) =>
      _serverErrors[key] ?? (_submitted ? check() : null);

  String? get _makeError => _local('make', () {
        final v = Validators.collapse(_make.text);
        return v.length < 2
            ? 'Enter the make, for example Maruti Suzuki.'
            : (v.length > 40 ? 'Keep this to 40 characters or fewer.' : null);
      });
  String? get _modelError => _local('model', () {
        final v = Validators.collapse(_model.text);
        return v.isEmpty
            ? 'Enter the model, for example Swift.'
            : (v.length > 40 ? 'Keep this to 40 characters or fewer.' : null);
      });
  String? get _colorError => _local(
      'color',
      () => Validators.collapse(_color.text).length > 30
          ? 'Keep this to 30 characters or fewer.'
          : null);
  String? get _registrationError => _local('registrationNumber',
      () => VehicleRules.registrationError(_registration.text));
  String? get _rulesError =>
      _serverErrors['acceptSafetyRules'] ??
      (_submitted && !_editing && !_accepted
          ? 'Accept the safety rules to add a vehicle.'
          : null);

  bool get _valid =>
      Validators.collapse(_make.text).length >= 2 &&
      Validators.collapse(_make.text).length <= 40 &&
      Validators.collapse(_model.text).isNotEmpty &&
      Validators.collapse(_model.text).length <= 40 &&
      Validators.collapse(_color.text).length <= 30 &&
      VehicleRules.registrationError(_registration.text) == null &&
      (_editing || _accepted);

  Future<void> _submit() async {
    setState(() {
      _submitted = true;
      _banner = null;
      _serverErrors = {};
    });
    if (!_valid) return;

    setState(() => _busy = true);
    final repo = ref.read(vehicleRepositoryProvider);
    try {
      final registration =
          VehicleRules.normalizeRegistration(_registration.text);
      final color = Validators.collapse(_color.text);
      final capacity = _category == VehicleCategory.car ? _capacity : 1;
      if (_editing) {
        final v = widget.vehicle!;
        final make = Validators.collapse(_make.text);
        final model = Validators.collapse(_model.text);
        await repo.update(
          v.id,
          VehicleUpdate(
            make: make == v.make ? null : make,
            model: model == v.model ? null : model,
            color: color.isNotEmpty && color != v.color ? color : null,
            clearColor: color.isEmpty && v.color != null,
            registrationNumber:
                registration == v.registrationNumber ? null : registration,
            passengerCapacity:
                capacity == v.passengerCapacity ? null : capacity,
          ),
        );
      } else {
        await repo.create(VehicleDraft(
          category: _category,
          make: Validators.collapse(_make.text),
          model: Validators.collapse(_model.text),
          color: color.isEmpty ? null : color,
          registrationNumber: registration,
          passengerCapacity: capacity,
          acceptSafetyRules: _accepted,
        ));
      }
      ref.invalidate(vehiclesProvider);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(_editing ? 'Vehicle saved.' : 'Vehicle added.')));
      if (context.canPop()) context.pop();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        if (e.code == 'VEHICLE_EXISTS') {
          _serverErrors = {'registrationNumber': e.message};
        } else if (e.fieldErrors.isNotEmpty) {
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

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final c = context.colors;
    final company = ref.watch(companyProvider).valueOrNull;
    final allowBikes = company?.policy.allowTwoWheelers ?? false;
    final vehicle = widget.vehicle;
    final reviewed = vehicle != null &&
        vehicle.verificationStatus != VerificationStatus.selfDeclared;

    return FormPage(
      title: _editing ? 'Edit vehicle' : 'Add vehicle',
      showBack: true,
      children: [
        if (_banner != null) ...[
          InlineBanner(_banner!, tone: BannerTone.error),
          const SizedBox(height: Space.lg)
        ],
        if (_editing)
          Align(
            alignment: Alignment.centerLeft,
            child: StatusChip(_category.label,
                icon: _category == VehicleCategory.car
                    ? Icons.directions_car
                    : Icons.two_wheeler),
          )
        else ...[
          Text('Vehicle type', style: text.labelMedium),
          const SizedBox(height: Space.sm),
          SegmentedButton<VehicleCategory>(
            showSelectedIcon: false,
            segments: [
              const ButtonSegment(
                  value: VehicleCategory.car,
                  label: Text('Car'),
                  icon: Icon(Icons.directions_car_outlined)),
              ButtonSegment(
                value: VehicleCategory.twoWheeler,
                label: const Text('Two-wheeler'),
                icon: const Icon(Icons.two_wheeler),
                enabled: allowBikes,
              ),
            ],
            selected: {_category},
            onSelectionChanged:
                _busy ? null : (s) => setState(() => _category = s.first),
          ),
          if (!allowBikes)
            Padding(
              padding: const EdgeInsets.only(top: Space.sm),
              child: Text("Bike pooling isn't enabled by your company yet.",
                  style: text.bodySmall),
            ),
        ],
        const SizedBox(height: Space.lg),
        AppTextField(
          fieldKey: const Key('vehicle-make'),
          label: 'Make',
          controller: _make,
          hint: 'Maruti Suzuki',
          textCapitalization: TextCapitalization.words,
          textInputAction: TextInputAction.next,
          enabled: !_busy,
          errorText: _makeError,
          onChanged: (_) => setState(() => _serverErrors.remove('make')),
        ),
        const SizedBox(height: Space.lg),
        AppTextField(
          fieldKey: const Key('vehicle-model'),
          label: 'Model',
          controller: _model,
          hint: 'Swift',
          textCapitalization: TextCapitalization.words,
          textInputAction: TextInputAction.next,
          enabled: !_busy,
          errorText: _modelError,
          onChanged: (_) => setState(() => _serverErrors.remove('model')),
        ),
        const SizedBox(height: Space.lg),
        AppTextField(
          fieldKey: const Key('vehicle-color'),
          label: 'Colour (optional)',
          controller: _color,
          textCapitalization: TextCapitalization.words,
          textInputAction: TextInputAction.next,
          helper: 'Helps your coworkers recognise the vehicle.',
          enabled: !_busy,
          errorText: _colorError,
          onChanged: (_) => setState(() => _serverErrors.remove('color')),
        ),
        const SizedBox(height: Space.lg),
        AppTextField(
          fieldKey: const Key('vehicle-registration'),
          label: 'Registration number',
          controller: _registration,
          hint: 'KA01AB1234',
          textCapitalization: TextCapitalization.characters,
          textInputAction: TextInputAction.done,
          autocorrect: false,
          inputFormatters: [
            TextInputFormatter.withFunction(
                (o, n) => n.copyWith(text: n.text.toUpperCase())),
          ],
          helper: 'Only you and your company admin can see the full number.',
          enabled: !_busy,
          errorText: _registrationError,
          onChanged: (_) =>
              setState(() => _serverErrors.remove('registrationNumber')),
          onSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: Space.xl),
        _CapacitySection(
          category: _category,
          capacity: _capacity,
          error: _serverErrors['passengerCapacity'],
          enabled: !_busy,
          onChanged: (n) => setState(() {
            _capacity = n;
            _serverErrors.remove('passengerCapacity');
          }),
        ),
        if (reviewed) ...[
          const SizedBox(height: Space.xl),
          const InlineBanner(
            'Changing the registration number, make, model or seats means your company will need to review this vehicle again.',
            tone: BannerTone.warning,
          ),
        ],
        if (!_editing) ...[
          const SizedBox(height: Space.xl),
          AppCard(
            padding: const EdgeInsets.all(Space.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Safety rules', style: text.titleSmall),
                const SizedBox(height: Space.sm),
                for (final rule in VehicleRules.safetyRules(_category))
                  Padding(
                    padding: const EdgeInsets.only(bottom: Space.xs),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Padding(
                            padding: const EdgeInsets.only(top: 2),
                            child:
                                Icon(Icons.check, size: 16, color: c.accent)),
                        const SizedBox(width: Space.sm),
                        Expanded(child: Text(rule, style: text.bodyMedium)),
                      ],
                    ),
                  ),
              ],
            ),
          ),
          CheckboxListTile(
            key: const Key('vehicle-accept-rules'),
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            value: _accepted,
            onChanged: _busy
                ? null
                : (v) => setState(() {
                      _accepted = v ?? false;
                      _serverErrors.remove('acceptSafetyRules');
                    }),
            title: const Text('I understand and will follow these rules'),
            subtitle: _rulesError == null
                ? null
                : Text(_rulesError!,
                    style: text.bodySmall!.copyWith(color: c.danger)),
          ),
        ] else if (vehicle?.rulesAcceptedAt != null) ...[
          const SizedBox(height: Space.lg),
          Text(
            'You accepted the safety rules on ${DateFormat.yMMMMd().format(vehicle!.rulesAcceptedAt!)}.',
            style: text.bodySmall,
          ),
        ],
        const SizedBox(height: Space.xxl),
        AppButton(
            label: _editing ? 'Save changes' : 'Add vehicle',
            loading: _busy,
            onPressed: _submit),
      ],
    );
  }
}

class _CapacitySection extends StatelessWidget {
  const _CapacitySection({
    required this.category,
    required this.capacity,
    required this.onChanged,
    required this.enabled,
    this.error,
  });

  final VehicleCategory category;
  final int capacity;
  final ValueChanged<int> onChanged;
  final bool enabled;
  final String? error;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final c = context.colors;

    if (category == VehicleCategory.twoWheeler) {
      return Row(
        children: [
          Icon(Icons.info_outline, size: 18, color: c.textMuted),
          const SizedBox(width: Space.sm),
          Expanded(
              child: Text('A two-wheeler carries exactly one pillion rider.',
                  style: text.bodyMedium)),
        ],
      );
    }

    final choices = VehicleRules.capacityChoices(category);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Passenger seats', style: text.titleSmall),
                  const SizedBox(height: 2),
                  Text(
                      'How many coworkers you can carry, not counting yourself.',
                      style: text.bodySmall),
                ],
              ),
            ),
            IconButton(
              tooltip: 'Fewer seats',
              icon: const Icon(Icons.remove_circle_outline),
              onPressed: enabled && capacity > choices.first
                  ? () => onChanged(capacity - 1)
                  : null,
            ),
            Semantics(
              label: 'Passenger seats: $capacity',
              child: ExcludeSemantics(
                  child: Text('$capacity',
                      style: text.titleMedium,
                      key: const Key('vehicle-capacity'))),
            ),
            IconButton(
              tooltip: 'More seats',
              icon: const Icon(Icons.add_circle_outline),
              onPressed: enabled && capacity < choices.last
                  ? () => onChanged(capacity + 1)
                  : null,
            ),
          ],
        ),
        if (error != null)
          Text(error!, style: text.bodySmall!.copyWith(color: c.danger)),
      ],
    );
  }
}
