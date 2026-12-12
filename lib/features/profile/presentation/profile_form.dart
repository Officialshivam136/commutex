import 'package:material_ui/material_ui.dart';

import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/utils/validators.dart';
import '../domain/app_user.dart';

/// The profile fields, shared by first-time setup and later editing.
/// Calls [onSubmit] with only the changes; shows server problems under the right field.
class ProfileForm extends StatefulWidget {
  const ProfileForm({
    super.key,
    required this.initial,
    required this.submitLabel,
    required this.onSubmit,
  });

  final UserProfile initial;
  final String submitLabel;
  final Future<void> Function(ProfileUpdate update) onSubmit;

  @override
  State<ProfileForm> createState() => _ProfileFormState();
}

class _ProfileFormState extends State<ProfileForm> {
  late final _name = TextEditingController(text: widget.initial.fullName ?? '');
  late final _designation =
      TextEditingController(text: widget.initial.designation ?? '');
  late final _phone = TextEditingController(text: widget.initial.phone ?? '');
  late final _contactName =
      TextEditingController(text: widget.initial.emergencyContact?.name ?? '');
  late final _contactPhone =
      TextEditingController(text: widget.initial.emergencyContact?.phone ?? '');
  late CommuteMode? _mode = widget.initial.commuteMode;

  bool _busy = false;
  bool _submitted = false;
  String? _banner;
  Map<String, String> _serverErrors = {};

  @override
  void dispose() {
    for (final c in [
      _name,
      _designation,
      _phone,
      _contactName,
      _contactPhone
    ]) {
      c.dispose();
    }
    super.dispose();
  }

  bool get _contactHalfFilled =>
      Validators.collapse(_contactName.text).isEmpty !=
      Validators.normalizePhone(_contactPhone.text).isEmpty;

  String? _error(String key, String? Function() local) =>
      _serverErrors[key] ?? (_submitted ? local() : null);

  String? get _nameError =>
      _error('fullName', () => Validators.fullName(_name.text));
  String? get _designationError =>
      _error('designation', () => Validators.designation(_designation.text));
  String? get _phoneError =>
      _error('phone', () => Validators.optionalPhone(_phone.text));
  String? get _modeError => _submitted && _mode == null
      ? 'Choose how you want to use CommuteX.'
      : null;
  String? get _contactNameError => _error('emergencyContact.name', () {
        final base = Validators.emergencyName(_contactName.text);
        if (base != null) return base;
        return _contactHalfFilled &&
                Validators.collapse(_contactName.text).isEmpty
            ? 'Add a name, or clear the phone number.'
            : null;
      });
  String? get _contactPhoneError => _error('emergencyContact.phone', () {
        final base = Validators.optionalPhone(_contactPhone.text);
        if (base != null) return base;
        return _contactHalfFilled &&
                Validators.normalizePhone(_contactPhone.text).isEmpty
            ? 'Add a phone number, or clear the name.'
            : null;
      });

  bool get _valid =>
      Validators.fullName(_name.text) == null &&
      Validators.designation(_designation.text) == null &&
      Validators.optionalPhone(_phone.text) == null &&
      _mode != null &&
      !_contactHalfFilled &&
      Validators.emergencyName(_contactName.text) == null &&
      Validators.optionalPhone(_contactPhone.text) == null;

  ProfileUpdate _buildUpdate() {
    final designation = Validators.collapse(_designation.text);
    final phone = Validators.normalizePhone(_phone.text);
    final contactName = Validators.collapse(_contactName.text);
    final contactPhone = Validators.normalizePhone(_contactPhone.text);
    final hasContact = contactName.isNotEmpty && contactPhone.isNotEmpty;
    return ProfileUpdate(
      fullName: Validators.collapse(_name.text),
      designation: designation.isEmpty ? null : designation,
      clearDesignation:
          designation.isEmpty && widget.initial.designation != null,
      commuteMode: _mode,
      phone: phone.isEmpty ? null : phone,
      clearPhone: phone.isEmpty && widget.initial.phone != null,
      emergencyContact: hasContact
          ? EmergencyContact(name: contactName, phone: contactPhone)
          : null,
      clearEmergencyContact:
          !hasContact && widget.initial.emergencyContact != null,
    );
  }

  Future<void> _submit() async {
    setState(() {
      _submitted = true;
      _banner = null;
      _serverErrors = {};
    });
    if (!_valid) return;
    setState(() => _busy = true);
    try {
      await widget.onSubmit(_buildUpdate());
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

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (_banner != null) ...[
          InlineBanner(_banner!, tone: BannerTone.error),
          const SizedBox(height: Space.lg)
        ],
        AppTextField(
          fieldKey: const Key('profile-name'),
          label: 'Full name',
          controller: _name,
          textCapitalization: TextCapitalization.words,
          textInputAction: TextInputAction.next,
          autofillHints: const [AutofillHints.name],
          prefixIcon: Icons.person_outline,
          enabled: !_busy,
          errorText: _nameError,
          onChanged: (_) => setState(() => _serverErrors.remove('fullName')),
        ),
        const SizedBox(height: Space.lg),
        AppTextField(
          fieldKey: const Key('profile-designation'),
          label: 'Designation (optional)',
          controller: _designation,
          textCapitalization: TextCapitalization.words,
          textInputAction: TextInputAction.next,
          prefixIcon: Icons.badge_outlined,
          enabled: !_busy,
          errorText: _designationError,
          onChanged: (_) => setState(() => _serverErrors.remove('designation')),
        ),
        const SizedBox(height: Space.xl),
        Text('How will you use CommuteX?', style: text.titleSmall),
        const SizedBox(height: Space.md),
        for (final mode in CommuteMode.values) ...[
          _ModeTile(
            mode: mode,
            selected: _mode == mode,
            enabled: !_busy,
            onTap: () => setState(() => _mode = mode),
          ),
          const SizedBox(height: Space.sm),
        ],
        if (_modeError != null)
          Padding(
            padding: const EdgeInsets.only(top: Space.xs),
            child: Text(_modeError!,
                style: text.bodySmall!.copyWith(color: context.colors.danger)),
          ),
        const SizedBox(height: Space.lg),
        AppTextField(
          fieldKey: const Key('profile-phone'),
          label: 'Your phone (optional)',
          controller: _phone,
          keyboardType: TextInputType.phone,
          textInputAction: TextInputAction.next,
          autofillHints: const [AutofillHints.telephoneNumber],
          prefixIcon: Icons.phone_outlined,
          enabled: !_busy,
          errorText: _phoneError,
          helper: 'Optional. Your company cannot see it.',
          onChanged: (_) => setState(() => _serverErrors.remove('phone')),
        ),
        const SizedBox(height: Space.xl),
        Text('Emergency contact (optional)', style: text.titleSmall),
        const SizedBox(height: Space.xs),
        Text(
          'Someone we can show you to call if something goes wrong on a ride. You can add this later.',
          style: text.bodySmall,
        ),
        const SizedBox(height: Space.md),
        AppTextField(
          fieldKey: const Key('profile-contact-name'),
          label: 'Contact name',
          controller: _contactName,
          textCapitalization: TextCapitalization.words,
          textInputAction: TextInputAction.next,
          prefixIcon: Icons.contact_phone_outlined,
          enabled: !_busy,
          errorText: _contactNameError,
          onChanged: (_) =>
              setState(() => _serverErrors.remove('emergencyContact.name')),
        ),
        const SizedBox(height: Space.lg),
        AppTextField(
          fieldKey: const Key('profile-contact-phone'),
          label: 'Contact phone',
          controller: _contactPhone,
          keyboardType: TextInputType.phone,
          textInputAction: TextInputAction.done,
          prefixIcon: Icons.phone_outlined,
          enabled: !_busy,
          errorText: _contactPhoneError,
          onChanged: (_) =>
              setState(() => _serverErrors.remove('emergencyContact.phone')),
          onSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: Space.xxl),
        AppButton(
            label: widget.submitLabel, loading: _busy, onPressed: _submit),
      ],
    );
  }
}

class _ModeTile extends StatelessWidget {
  const _ModeTile(
      {required this.mode,
      required this.selected,
      required this.enabled,
      required this.onTap});

  final CommuteMode mode;
  final bool selected;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final text = Theme.of(context).textTheme;
    return Semantics(
      button: true,
      inMutuallyExclusiveGroup: true,
      checked: selected,
      label: '${mode.label}. ${mode.description}',
      child: ExcludeSemantics(
        child: AppCard(
          highlight: selected,
          onTap: enabled ? onTap : null,
          padding: const EdgeInsets.symmetric(
              horizontal: Space.lg, vertical: Space.md),
          child: Row(
            children: [
              Icon(
                selected
                    ? Icons.radio_button_checked
                    : Icons.radio_button_unchecked,
                color: selected ? c.accent : c.textMuted,
              ),
              const SizedBox(width: Space.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(mode.label, style: text.titleSmall),
                    const SizedBox(height: 2),
                    Text(mode.description, style: text.bodySmall),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
