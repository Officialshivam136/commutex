import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/utils/validators.dart';
import 'session_controller.dart';

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _passwordFocus = FocusNode();
  bool _busy = false;
  bool _submitted = false;
  String? _error;
  String? _serverEmailError;
  String? _serverPasswordError;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _passwordFocus.dispose();
    super.dispose();
  }

  String? get _emailError =>
      _serverEmailError ?? (_submitted ? Validators.email(_email.text) : null);

  String? get _passwordError {
    if (_serverPasswordError != null) return _serverPasswordError;
    if (!_submitted) return null;
    if (_password.text.isEmpty) return 'Choose a password.';
    return Validators.passwordAcceptable(_password.text, _email.text)
        ? null
        : 'This password does not meet the rules below.';
  }

  Future<void> _submit() async {
    setState(() {
      _submitted = true;
      _error = null;
      _serverEmailError = null;
      _serverPasswordError = null;
    });
    if (Validators.email(_email.text) != null ||
        !Validators.passwordAcceptable(_password.text, _email.text)) {
      return;
    }

    setState(() => _busy = true);
    final email = _email.text.trim();
    try {
      await ref
          .read(authRepositoryProvider)
          .register(email: email, password: _password.text);
      if (mounted) context.go(Routes.withEmail(Routes.verifyEmail, email));
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        switch (e.code) {
          case 'COMPANY_NOT_SUPPORTED':
            _serverEmailError = e.message;
          case 'WEAK_PASSWORD':
            _serverPasswordError = e.messageFor('password') ?? e.message;
          case 'VALIDATION_FAILED':
            _serverEmailError = e.messageFor('email');
            _serverPasswordError = e.messageFor('password');
            if (_serverEmailError == null && _serverPasswordError == null) {
              _error = e.message;
            }
          default:
            _error = e.message;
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
    final rules = Validators.passwordRules(_password.text, _email.text);

    return FormPage(
      showBack: context.canPop(),
      children: [
        const SizedBox(height: Space.md),
        const ScreenHeader(
          title: 'Create your account',
          subtitle:
              'Use your company email. We will send a 6-digit code to confirm it.',
        ),
        const SizedBox(height: Space.xl),
        if (_error != null) ...[
          InlineBanner(_error!, tone: BannerTone.error),
          const SizedBox(height: Space.lg)
        ],
        AutofillGroup(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AppTextField(
                fieldKey: const Key('register-email'),
                label: 'Work email',
                controller: _email,
                hint: 'name@yourcompany.com',
                keyboardType: TextInputType.emailAddress,
                textInputAction: TextInputAction.next,
                autofillHints: const [
                  AutofillHints.newUsername,
                  AutofillHints.email
                ],
                prefixIcon: Icons.mail_outline,
                autocorrect: false,
                enabled: !_busy,
                errorText: _emailError,
                onChanged: (_) => setState(() => _serverEmailError = null),
                onSubmitted: (_) => _passwordFocus.requestFocus(),
              ),
              const SizedBox(height: Space.lg),
              PasswordField(
                fieldKey: const Key('register-password'),
                label: 'Password',
                controller: _password,
                enabled: !_busy,
                errorText: _passwordError,
                autofillHints: const [AutofillHints.newPassword],
                textInputAction: TextInputAction.done,
                onChanged: (_) => setState(() => _serverPasswordError = null),
                onSubmitted: (_) => _submit(),
              ),
            ],
          ),
        ),
        const SizedBox(height: Space.md),
        for (final rule in rules)
          Padding(
            padding: const EdgeInsets.only(bottom: Space.xs),
            child: Row(
              children: [
                Icon(
                  rule.met ? Icons.check_circle : Icons.radio_button_unchecked,
                  size: 16,
                  color: rule.met ? c.success : c.textMuted,
                  semanticLabel: rule.met ? 'Met' : 'Not met',
                ),
                const SizedBox(width: Space.sm),
                Expanded(child: Text(rule.label, style: text.bodySmall)),
              ],
            ),
          ),
        const SizedBox(height: Space.xl),
        AppButton(label: 'Create account', loading: _busy, onPressed: _submit),
        const SizedBox(height: Space.lg),
        Wrap(
          alignment: WrapAlignment.center,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text(
                'By continuing you agree to how we use your data, described in the ',
                style: text.bodySmall),
            GestureDetector(
              onTap: () => context.push(Routes.privacy),
              child: Text(
                'privacy notice',
                style: text.bodySmall!.copyWith(
                    color: c.accent, decoration: TextDecoration.underline),
              ),
            ),
            Text('.', style: text.bodySmall),
          ],
        ),
        const SizedBox(height: Space.lg),
        Wrap(
          alignment: WrapAlignment.center,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text('Already have an account?', style: text.bodyMedium),
            TextButton(
              onPressed: _busy ? null : () => context.go(Routes.login),
              child: const Text('Sign in'),
            ),
          ],
        ),
      ],
    );
  }
}
