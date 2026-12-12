import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/utils/validators.dart';
import 'session_controller.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _passwordFocus = FocusNode();
  bool _busy = false;
  bool _submitted = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _passwordFocus.dispose();
    super.dispose();
  }

  String? get _emailError => _submitted ? Validators.email(_email.text) : null;
  String? get _passwordError =>
      _submitted && _password.text.isEmpty ? 'Enter your password.' : null;

  Future<void> _submit() async {
    setState(() {
      _submitted = true;
      _error = null;
    });
    if (Validators.email(_email.text) != null || _password.text.isEmpty) return;

    setState(() => _busy = true);
    final email = _email.text.trim();
    try {
      await ref
          .read(sessionControllerProvider.notifier)
          .login(email: email, password: _password.text);
      // The router moves on as soon as the session changes.
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.code == 'EMAIL_NOT_VERIFIED') {
        try {
          await ref.read(authRepositoryProvider).resendCode(email);
        } on ApiException {
          // The verification screen has its own resend button.
        }
        if (mounted) context.go(Routes.withEmail(Routes.verifyEmail, email));
        return;
      }
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionControllerProvider);
    final notice = session is SessionSignedOut ? session.notice : null;
    final text = Theme.of(context).textTheme;

    return FormPage(
      children: [
        const SizedBox(height: Space.xl),
        const Align(
            alignment: Alignment.centerLeft, child: BrandMark(size: 48)),
        const SizedBox(height: Space.xl),
        const ScreenHeader(
            title: 'Welcome back', subtitle: 'Sign in with your work email.'),
        const SizedBox(height: Space.xl),
        if (notice != null) ...[
          InlineBanner(notice),
          const SizedBox(height: Space.lg)
        ],
        if (_error != null) ...[
          InlineBanner(_error!, tone: BannerTone.error),
          const SizedBox(height: Space.lg)
        ],
        AutofillGroup(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AppTextField(
                fieldKey: const Key('login-email'),
                label: 'Work email',
                controller: _email,
                keyboardType: TextInputType.emailAddress,
                textInputAction: TextInputAction.next,
                autofillHints: const [
                  AutofillHints.username,
                  AutofillHints.email
                ],
                prefixIcon: Icons.mail_outline,
                autocorrect: false,
                enabled: !_busy,
                errorText: _emailError,
                onChanged: (_) => setState(() {}),
                onSubmitted: (_) => _passwordFocus.requestFocus(),
              ),
              const SizedBox(height: Space.lg),
              PasswordField(
                fieldKey: const Key('login-password'),
                label: 'Password',
                controller: _password,
                enabled: !_busy,
                errorText: _passwordError,
                textInputAction: TextInputAction.done,
                onChanged: (_) => setState(() {}),
                onSubmitted: (_) => _submit(),
              ),
            ],
          ),
        ),
        Align(
          alignment: Alignment.centerRight,
          child: TextButton(
            onPressed: _busy ? null : () => context.push(Routes.forgotPassword),
            child: const Text('Forgot password?'),
          ),
        ),
        const SizedBox(height: Space.sm),
        AppButton(label: 'Sign in', loading: _busy, onPressed: _submit),
        const SizedBox(height: Space.xl),
        Wrap(
          alignment: WrapAlignment.center,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text('New to CommuteX?', style: text.bodyMedium),
            TextButton(
              onPressed: _busy ? null : () => context.go(Routes.register),
              child: const Text('Create account'),
            ),
          ],
        ),
      ],
    );
  }
}
