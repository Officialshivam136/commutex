import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/presentation/session_controller.dart';

/// The user asked to delete their account and is inside the grace period.
class DeletionPendingScreen extends ConsumerStatefulWidget {
  const DeletionPendingScreen({super.key});

  @override
  ConsumerState<DeletionPendingScreen> createState() =>
      _DeletionPendingScreenState();
}

class _DeletionPendingScreenState extends ConsumerState<DeletionPendingScreen> {
  bool _busy = false;
  String? _error;

  Future<void> _keep() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(sessionControllerProvider.notifier).cancelDeletion();
      // The router moves on as soon as the account is active again.
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionControllerProvider);
    final date =
        session is SessionSignedIn ? session.user.deletionScheduledFor : null;
    final text = Theme.of(context).textTheme;
    final c = context.colors;

    return FormPage(
      children: [
        const SizedBox(height: Space.xxl),
        Center(
          child: Container(
            width: 96,
            height: 96,
            decoration: BoxDecoration(
                color: c.danger.withValues(alpha: 0.12),
                shape: BoxShape.circle),
            child: Icon(Icons.delete_outline, size: 44, color: c.danger),
          ),
        ),
        const SizedBox(height: Space.xl),
        Text('Your account is scheduled for deletion',
            style: text.headlineSmall, textAlign: TextAlign.center),
        const SizedBox(height: Space.md),
        Text(
          date == null
              ? 'Your account and profile will be permanently deleted soon.'
              : 'Your account and profile will be permanently deleted on ${DateFormat.yMMMMd().format(date)}.',
          style: text.bodyLarge!.copyWith(color: c.textMuted),
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: Space.xl),
        if (_error != null) ...[
          InlineBanner(_error!, tone: BannerTone.error),
          const SizedBox(height: Space.lg)
        ],
        AppButton(label: 'Keep my account', loading: _busy, onPressed: _keep),
        const SizedBox(height: Space.sm),
        AppButton(
          label: 'Sign out',
          kind: AppButtonKind.ghost,
          onPressed: _busy
              ? null
              : () => ref.read(sessionControllerProvider.notifier).logout(),
        ),
      ],
    );
  }
}
