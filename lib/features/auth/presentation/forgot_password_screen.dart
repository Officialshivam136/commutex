import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/utils/validators.dart';
import 'session_controller.dart';

class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  ConsumerState<ForgotPasswordScreen> createState() =>
      _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  final _email = TextEditingController();
  bool _busy = false;
  bool _submitted = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _submitted = true;
      _error = null;
    });
    if (Validators.email(_email.text) != null) return;
    setState(() => _busy = true);
    final email = _email.text.trim();
    try {
      await ref.read(authRepositoryProvider).forgotPassword(email);
      if (mounted) {
        context.pushReplacement(Routes.withEmail(Routes.resetPassword, email));
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return FormPage(
      showBack: true,
      children: [
        const SizedBox(height: Space.md),
        const ScreenHeader(
          title: 'Reset your password',
          subtitle:
              "Enter your work email and we'll send a code to set a new password.",
        ),
        const SizedBox(height: Space.xl),
        if (_error != null) ...[
          InlineBanner(_error!, tone: BannerTone.error),
          const SizedBox(height: Space.lg)
        ],
        AppTextField(
          fieldKey: const Key('forgot-email'),
          label: 'Work email',
          controller: _email,
          keyboardType: TextInputType.emailAddress,
          textInputAction: TextInputAction.done,
          autofillHints: const [AutofillHints.email],
          prefixIcon: Icons.mail_outline,
          autocorrect: false,
          enabled: !_busy,
          errorText: _submitted ? Validators.email(_email.text) : null,
          onChanged: (_) => setState(() {}),
          onSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: Space.xl),
        AppButton(label: 'Send code', loading: _busy, onPressed: _submit),
      ],
    );
  }
}
