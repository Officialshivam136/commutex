import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design_system/design_system.dart';
import '../../auth/presentation/session_controller.dart';
import '../domain/app_user.dart';
import 'profile_form.dart';

/// First-run profile. Shown until the profile is complete, whatever the account's approval state.
class ProfileSetupScreen extends ConsumerWidget {
  const ProfileSetupScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionControllerProvider);
    final user = session is SessionSignedIn ? session.user : null;

    return FormPage(
      children: [
        const SizedBox(height: Space.md),
        ScreenHeader(
          title: "Let's set up your profile",
          subtitle: user?.companyName == null
              ? 'Coworkers see your name and role when you ride together.'
              : 'Coworkers at ${user!.companyName} see your name and role when you ride together.',
        ),
        const SizedBox(height: Space.xl),
        ProfileForm(
          initial: user?.profile ?? const UserProfile(),
          submitLabel: 'Continue',
          onSubmit: (update) => ref
              .read(sessionControllerProvider.notifier)
              .updateProfile(update),
        ),
      ],
    );
  }
}
