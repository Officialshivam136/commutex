import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import 'session_controller.dart';

/// How long the user must wait between "resend" requests (the server enforces the same 60 seconds).
const resendCooldown = Duration(seconds: 60);

class VerifyEmailScreen extends ConsumerStatefulWidget {
  const VerifyEmailScreen({super.key, required this.email});

  final String email;

  @override
  ConsumerState<VerifyEmailScreen> createState() => _VerifyEmailScreenState();
}

class _VerifyEmailScreenState extends ConsumerState<VerifyEmailScreen> {
  final _code = TextEditingController();
  Timer? _timer;
  int _secondsLeft = resendCooldown.inSeconds;
  bool _busy = false;
  bool _resending = false;
  String? _error;
  String? _info;

  @override
  void initState() {
    super.initState();
    _startCooldown();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _code.dispose();
    super.dispose();
  }

  void _startCooldown() {
    _timer?.cancel();
    setState(() => _secondsLeft = resendCooldown.inSeconds);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) return;
      setState(() =>
          _secondsLeft = (_secondsLeft - 1).clamp(0, resendCooldown.inSeconds));
      if (_secondsLeft == 0) t.cancel();
    });
  }

  Future<void> _verify(String code) async {
    setState(() {
      _busy = true;
      _error = null;
      _info = null;
    });
    try {
      await ref
          .read(sessionControllerProvider.notifier)
          .verifyEmail(email: widget.email, code: code);
      // The router moves on as soon as the session changes.
    } on ApiException catch (e) {
      if (!mounted) return;
      _code.clear();
      setState(() {
        _error = switch (e.code) {
          'INVALID_CODE' =>
            "That code isn't right. Check the email and try again.",
          'CODE_EXPIRED' => 'That code has expired. Request a new one below.',
          'TOO_MANY_ATTEMPTS' =>
            'Too many wrong attempts. Request a new code below.',
          _ => e.message,
        };
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _resend() async {
    setState(() {
      _resending = true;
      _error = null;
      _info = null;
    });
    try {
      await ref.read(authRepositoryProvider).resendCode(widget.email);
      if (!mounted) return;
      _code.clear();
      setState(() =>
          _info = 'If a code is due, it is on its way to ${widget.email}.');
      _startCooldown();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _resending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.email.isEmpty) {
      return Scaffold(
        body: SafeArea(
          child: EmptyState(
            icon: Icons.mark_email_unread_outlined,
            title: 'No email to verify',
            message: 'Start by creating your account.',
            actionLabel: 'Create account',
            onAction: () => context.go(Routes.register),
          ),
        ),
      );
    }

    final canResend = _secondsLeft == 0 && !_resending && !_busy;
    final text = Theme.of(context).textTheme;

    return FormPage(
      showBack: true,
      children: [
        const SizedBox(height: Space.md),
        ScreenHeader(
          title: 'Check your email',
          subtitle:
              'We sent a 6-digit code to ${widget.email}. It expires in 15 minutes.',
        ),
        const SizedBox(height: Space.xl),
        if (_info != null) ...[
          InlineBanner(_info!, tone: BannerTone.success),
          const SizedBox(height: Space.lg)
        ],
        OtpField(
          controller: _code,
          enabled: !_busy,
          errorText: _error,
          onCompleted: _verify,
        ),
        const SizedBox(height: Space.xl),
        if (_busy)
          const Center(
              child: SizedBox(
                  width: 24,
                  height: 24,
                  child: CircularProgressIndicator(strokeWidth: 2.4)))
        else
          AppButton(
            label: 'Verify',
            onPressed:
                _code.text.length == 6 ? () => _verify(_code.text) : null,
          ),
        const SizedBox(height: Space.lg),
        Center(
          child: TextButton(
            onPressed: canResend ? _resend : null,
            child: Text(_secondsLeft > 0
                ? 'Resend code in ${_secondsLeft}s'
                : 'Resend code'),
          ),
        ),
        Center(
          child: TextButton(
            onPressed: _busy ? null : () => context.go(Routes.register),
            child: const Text('Use a different email'),
          ),
        ),
        const SizedBox(height: Space.md),
        Text(
          'Codes can take a minute to arrive. Check your spam folder too.',
          style: text.bodySmall,
          textAlign: TextAlign.center,
        ),
      ],
    );
  }
}
