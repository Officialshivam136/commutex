import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../auth/presentation/session_controller.dart';
import '../domain/app_user.dart';
import 'user_avatar.dart';

class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionControllerProvider);
    if (session is! SessionSignedIn) {
      return const Scaffold(body: SizedBox.shrink());
    }
    final user = session.user;
    final text = Theme.of(context).textTheme;
    final c = context.colors;

    return FormPage(
      title: 'Account',
      showBack: true,
      children: [
        Row(
          children: [
            UserAvatar(user: user, size: 64),
            const SizedBox(width: Space.lg),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(user.displayName, style: text.titleLarge),
                  const SizedBox(height: 2),
                  Text(user.email, style: text.bodySmall),
                  if (user.profile.designation != null ||
                      user.companyName != null) ...[
                    const SizedBox(height: 2),
                    Text(
                      [user.profile.designation, user.companyName]
                          .whereType<String>()
                          .join(' · '),
                      style: text.bodySmall,
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: Space.lg),
        VerificationChips(user: user),
        const SizedBox(height: Space.xl),
        if (user.status == UserStatus.active) ...[
          _Section(children: [
            _Row(
              icon: Icons.directions_car_outlined,
              label: 'My vehicles',
              onTap: () => context.push(Routes.vehicles),
            ),
            _Row(
              icon: Icons.route_outlined,
              label: 'My commute',
              onTap: () => context.push(Routes.commute),
            ),
          ]),
          const SizedBox(height: Space.lg),
        ],
        _Section(children: [
          _Row(
            icon: Icons.edit_outlined,
            label: 'Edit profile',
            onTap: () => context.push(Routes.editProfile),
          ),
          _Row(
            icon: Icons.privacy_tip_outlined,
            label: 'Privacy notice',
            onTap: () => context.push(Routes.privacy),
          ),
        ]),
        const SizedBox(height: Space.lg),
        _Section(children: [
          _Row(
            icon: Icons.logout,
            label: 'Sign out',
            onTap: () => ref.read(sessionControllerProvider.notifier).logout(),
          ),
          _Row(
            icon: Icons.delete_outline,
            label: 'Delete my account',
            color: c.danger,
            onTap: () => context.push(Routes.deleteAccount),
          ),
        ]),
      ],
    );
  }
}

/// What has actually been verified about this person, worded precisely: a verified mailbox is not
/// presented as proof of employment unless the company has accepted it as such.
class VerificationChips extends StatelessWidget {
  const VerificationChips({super.key, required this.user});

  final AppUser user;

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: Space.sm,
      runSpacing: Space.sm,
      children: [
        if (user.emailVerified)
          const StatusChip('Work email verified',
              tone: ChipTone.success, icon: Icons.mark_email_read_outlined),
        if (user.companyApproved)
          StatusChip(
            user.companyName == null
                ? 'Approved by company'
                : 'Approved by ${user.companyName}',
            tone: ChipTone.accent,
            icon: Icons.verified_outlined,
          )
        else if (user.status == UserStatus.pendingApproval)
          const StatusChip('Awaiting company approval',
              tone: ChipTone.warning, icon: Icons.hourglass_top_rounded),
      ],
    );
  }
}

class _Section extends StatelessWidget {
  const _Section({required this.children});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    // A Material, not a coloured box: list rows paint their tap ripple on the nearest Material.
    return Material(
      color: c.surface,
      shape: RoundedRectangleBorder(
          borderRadius: Radii.card, side: BorderSide(color: c.border)),
      clipBehavior: Clip.antiAlias,
      child: Column(
        children: [
          for (var i = 0; i < children.length; i++) ...[
            if (i > 0) const Divider(height: 1),
            children[i],
          ],
        ],
      ),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row(
      {required this.icon,
      required this.label,
      required this.onTap,
      this.color});

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final fg = color ?? c.text;
    return ListTile(
      leading: Icon(icon, color: color ?? c.textMuted),
      title: Text(label,
          style: Theme.of(context).textTheme.bodyLarge!.copyWith(color: fg)),
      trailing: Icon(Icons.chevron_right, color: c.textMuted),
      onTap: onTap,
    );
  }
}
