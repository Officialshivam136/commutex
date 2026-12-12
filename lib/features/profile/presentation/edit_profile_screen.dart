import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/design_system/design_system.dart';
import '../../auth/presentation/session_controller.dart';
import '../domain/app_user.dart';
import 'profile_form.dart';
import 'profile_photo_section.dart';

class EditProfileScreen extends ConsumerWidget {
  const EditProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionControllerProvider);
    final user = session is SessionSignedIn ? session.user : null;

    return FormPage(
      title: 'Edit profile',
      showBack: true,
      children: [
        const ProfilePhotoSection(),
        ProfileForm(
          initial: user?.profile ?? const UserProfile(),
          submitLabel: 'Save changes',
          onSubmit: (update) async {
            await ref
                .read(sessionControllerProvider.notifier)
                .updateProfile(update);
            if (!context.mounted) return;
            ScaffoldMessenger.of(context)
                .showSnackBar(const SnackBar(content: Text('Profile saved.')));
            if (context.canPop()) context.pop();
          },
        ),
      ],
    );
  }
}
