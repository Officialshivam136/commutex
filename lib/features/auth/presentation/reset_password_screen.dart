import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/utils/validators.dart';
import 'session_controller.dart';

class ResetPasswordScreen extends ConsumerStatefulWidget {
  const ResetPasswordScreen({super.key, required this.email});

  final String email;

  @override
  ConsumerState<ResetPasswordScreen> createState() =>
      _ResetPasswordScreenState();
}

class _ResetPasswordScreenState extends ConsumerState<ResetPasswordScreen> {
  final _code = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  bool _submitted = false;
  String? _error;
  String? _codeError;
  String? _serverPasswordError;

  @override
  void dispose() {
    _code.dispose();
    _password.dispose();
    super.dispose();
  }

  String? get _passwordError {
    if (_serverPasswordError != null) return _serverPasswordError;
    if (!_submitted) return null;
    return Validators.passwordAcceptable(_password.text, widget.email)
        ? null
        : 'This password does not meet the rules below.';
  }

  Future<void> _submit() async {
    setState(() {
      _submitted = true;
      _error = null;
      _codeError = null;
      _serverPasswordError = null;
    });
    if (_code.text.length != 6) {
      setState(() => _codeError = 'Enter the 6-digit code from the email.');
      return;
    }
    if (!Validators.passwordAcceptable(_password.text, widget.email)) return;

    setState(() => _busy = true);
    try {
      await ref.read(authRepositoryProvider).resetPassword(
            email: widget.email,
            code: _code.text,
            newPassword: _password.text,
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text('Password updated. Sign in with your new password.')),
      );
      context.go(Routes.login);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        switch (e.code) {
          case 'INVALID_CODE':
            _codeError = "That code isn't right.";
            _code.clear();
          case 'CODE_EXPIRED':
            _codeError =
                'That code has expired. Go back and request a new one.';
          case 'TOO_MANY_ATTEMPTS':
            _codeError =
                'Too many wrong attempts. Go back and request a new code.';
          case 'WEAK_PASSWORD':
            _serverPasswordError = e.messageFor('password') ?? e.message;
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

    if (widget.email.isEmpty) {
      return Scaffold(
        body: SafeArea(
          child: EmptyState(
            icon: Icons.lock_reset,
            title: 'Start from the beginning',
            message: 'Enter your email first so we can send you a code.',
            actionLabel: 'Reset password',
            onAction: () => context.go(Routes.forgotPassword),
          ),
        ),
      );
    }

    return FormPage(
      showBack: true,
      children: [
        const SizedBox(height: Space.md),
        ScreenHeader(
          title: 'Choose a new password',
          subtitle:
              'If an account exists for ${widget.email}, a code is on its way. Enter it below.',
        ),
        const SizedBox(height: Space.xl),
        if (_error != null) ...[
          InlineBanner(_error!, tone: BannerTone.error),
          const SizedBox(height: Space.lg)
        ],
        Text('Code', style: text.labelMedium),
        const SizedBox(height: Space.sm - 2),
        OtpField(
            controller: _code,
            errorText: _codeError,
            enabled: !_busy,
            onCompleted: (_) {}),
        const SizedBox(height: Space.lg),
        PasswordField(
          fieldKey: const Key('reset-password'),
          label: 'New password',
          controller: _password,
          enabled: !_busy,
          errorText: _passwordError,
          autofillHints: const [AutofillHints.newPassword],
          textInputAction: TextInputAction.done,
          onChanged: (_) => setState(() => _serverPasswordError = null),
          onSubmitted: (_) => _submit(),
        ),
        const SizedBox(height: Space.md),
        for (final rule
            in Validators.passwordRules(_password.text, widget.email))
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
        AppButton(label: 'Update password', loading: _busy, onPressed: _submit),
        const SizedBox(height: Space.sm),
        Center(
          child: TextButton(
            onPressed: _busy
                ? null
                : () => context.pushReplacement(Routes.forgotPassword),
            child: const Text('Send a new code'),
          ),
        ),
      ],
    );
  }
}
