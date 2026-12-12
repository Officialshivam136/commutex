import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart' show PlatformException;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/presentation/session_controller.dart';
import '../domain/app_user.dart';
import '../domain/photo_picker.dart';
import 'photo_providers.dart';
import 'user_avatar.dart';

/// The photo at the top of Edit profile: add, replace or remove it, and choose whether coworkers see it.
class ProfilePhotoSection extends ConsumerStatefulWidget {
  const ProfilePhotoSection({super.key});

  @override
  ConsumerState<ProfilePhotoSection> createState() =>
      _ProfilePhotoSectionState();
}

class _ProfilePhotoSectionState extends ConsumerState<ProfilePhotoSection> {
  bool _busy = false;
  String? _error;

  Future<void> _choose() async {
    final action = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (c) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: const Text('Choose from gallery'),
              onTap: () => Navigator.pop(c, 'gallery'),
            ),
            if (!kIsWeb)
              ListTile(
                leading: const Icon(Icons.photo_camera_outlined),
                title: const Text('Take a photo'),
                onTap: () => Navigator.pop(c, 'camera'),
              ),
          ],
        ),
      ),
    );
    if (action == null) return;
    await _pick(action == 'camera' ? PhotoSource.camera : PhotoSource.gallery);
  }

  Future<void> _pick(PhotoSource source) async {
    setState(() => _error = null);
    try {
      final photo = await ref.read(photoPickerProvider).pick(source);
      if (photo == null || !mounted) return;
      setState(() => _busy = true);
      await ref
          .read(sessionControllerProvider.notifier)
          .updatePhoto(photo.bytes, photo.contentType);
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(const SnackBar(content: Text('Photo updated.')));
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } on PlatformException {
      if (mounted) {
        setState(() => _error =
            "Couldn't open your photos. Check the app's permissions in your phone's settings.");
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _remove() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(sessionControllerProvider.notifier).removePhoto();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _setVisible(bool visible) async {
    setState(() => _error = null);
    try {
      await ref
          .read(sessionControllerProvider.notifier)
          .updateProfile(ProfileUpdate(showPhoto: visible));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionControllerProvider);
    if (session is! SessionSignedIn) return const SizedBox.shrink();
    final user = session.user;
    final hasPhoto = user.profile.avatarUrl != null;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Center(child: UserAvatar(user: user, size: 96, showBadge: false)),
        const SizedBox(height: Space.md),
        if (_error != null) ...[
          InlineBanner(_error!, tone: BannerTone.error),
          const SizedBox(height: Space.md)
        ],
        if (_busy)
          const Center(
              child: SizedBox(
                  width: 24,
                  height: 24,
                  child: CircularProgressIndicator(strokeWidth: 2.4)))
        else
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              TextButton.icon(
                onPressed: _choose,
                icon: const Icon(Icons.add_a_photo_outlined, size: 18),
                label: Text(hasPhoto ? 'Change photo' : 'Add photo'),
              ),
              if (hasPhoto)
                TextButton(onPressed: _remove, child: const Text('Remove')),
            ],
          ),
        if (hasPhoto)
          SwitchListTile(
            key: const Key('show-photo'),
            contentPadding: EdgeInsets.zero,
            title: const Text('Show my photo to coworkers'),
            subtitle: const Text(
                'Only people in your company can see it, and only if you leave this on.'),
            value: user.profile.showPhoto,
            onChanged: _setVisible,
          ),
        const SizedBox(height: Space.lg),
      ],
    );
  }
}
