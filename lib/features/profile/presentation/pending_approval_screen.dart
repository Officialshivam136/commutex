import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/presentation/session_controller.dart';

/// Email is verified, but this company wants to approve each person itself before pooling opens up.
class PendingApprovalScreen extends ConsumerStatefulWidget {
  const PendingApprovalScreen({super.key});

  @override
  ConsumerState<PendingApprovalScreen> createState() =>
      _PendingApprovalScreenState();
}

class _PendingApprovalScreenState extends ConsumerState<PendingApprovalScreen> {
  bool _checking = false;
  String? _message;

  Future<void> _check() async {
    setState(() {
      _checking = true;
      _message = null;
    });
    try {
      await ref.read(sessionControllerProvider.notifier).refreshUser();
      if (mounted) {
        setState(() => _message =
            'Still waiting. Your company has not approved you yet, so check back later.');
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _message = e.message);
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionControllerProvider);
    final company =
        session is SessionSignedIn ? session.user.companyName : null;
    final text = Theme.of(context).textTheme;
    final c = context.colors;

    return FormPage(
      actions: [
        IconButton(
          tooltip: 'Account',
          icon: const Icon(Icons.account_circle_outlined),
          onPressed: () => context.push(Routes.account),
        ),
      ],
      children: [
        const SizedBox(height: Space.xxl),
        Center(
          child: Container(
            width: 96,
            height: 96,
            decoration:
                BoxDecoration(color: c.accentSoft, shape: BoxShape.circle),
            child: Icon(Icons.hourglass_top_rounded, size: 44, color: c.accent),
          ),
        ),
        const SizedBox(height: Space.xl),
        Text('Waiting for approval',
            style: text.headlineSmall, textAlign: TextAlign.center),
        const SizedBox(height: Space.md),
        Text(
          'Your work email is verified. ${company ?? 'Your company'} approves each person before they can '
          'offer or find rides. You will be able to continue as soon as they do.',
          style: text.bodyLarge!.copyWith(color: c.textMuted),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: Space.xl),
        if (_message != null) ...[
          InlineBanner(_message!),
          const SizedBox(height: Space.lg)
        ],
        AppButton(label: 'Check again', loading: _checking, onPressed: _check),
        const SizedBox(height: Space.sm),
        AppButton(
          label: 'Edit my profile',
          kind: AppButtonKind.secondary,
          onPressed: () => context.push(Routes.editProfile),
        ),
        const SizedBox(height: Space.sm),
        AppButton(
          label: 'Sign out',
          kind: AppButtonKind.ghost,
          onPressed: () =>
              ref.read(sessionControllerProvider.notifier).logout(),
        ),
      ],
    );
  }
}
