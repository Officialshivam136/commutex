import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/presentation/session_controller.dart';

/// Account deletion request. Asks for the password again, explains the grace period, and signs the
/// user out everywhere when it succeeds.
class DeleteAccountScreen extends ConsumerStatefulWidget {
  const DeleteAccountScreen({super.key});

  @override
  ConsumerState<DeleteAccountScreen> createState() =>
      _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends ConsumerState<DeleteAccountScreen> {
  final _password = TextEditingController();
  bool _busy = false;
  bool _submitted = false;
  String? _error;

  @override
  void dispose() {
    _password.dispose();
    super.dispose();
  }

  Future<void> _delete() async {
    setState(() {
      _submitted = true;
      _error = null;
    });
    if (_password.text.isEmpty) return;
    setState(() => _busy = true);
    try {
      await ref
          .read(sessionControllerProvider.notifier)
          .requestDeletion(_password.text);
      // Signed out: the router takes the user to the sign-in screen, which explains what happens next.
    } on ApiException catch (e) {
      if (mounted) {
        setState(() => _error = e.code == 'INVALID_CREDENTIALS'
            ? 'That password is not correct.'
            : e.message);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return FormPage(
      title: 'Delete account',
      showBack: true,
      children: [
        const InlineBanner(
          'Your account will be scheduled for permanent deletion after a short waiting period, and you '
          'will be signed out everywhere. We show you the exact date once you confirm. You can change '
          'your mind by signing in before then.',
          tone: BannerTone.warning,
        ),
        const SizedBox(height: Space.xl),
        Text('Confirm with your password', style: text.titleSmall),
        const SizedBox(height: Space.md),
        if (_error != null) ...[
          InlineBanner(_error!, tone: BannerTone.error),
          const SizedBox(height: Space.lg)
        ],
        PasswordField(
          fieldKey: const Key('delete-password'),
          label: 'Password',
          controller: _password,
          enabled: !_busy,
          errorText: _submitted && _password.text.isEmpty
              ? 'Enter your password.'
              : null,
          textInputAction: TextInputAction.done,
          onChanged: (_) => setState(() {}),
          onSubmitted: (_) => _delete(),
        ),
        const SizedBox(height: Space.xl),
        AppButton(
            label: 'Delete my account',
            kind: AppButtonKind.danger,
            loading: _busy,
            onPressed: _delete),
      ],
    );
  }
}
