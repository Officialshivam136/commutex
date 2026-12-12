import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/presentation/session_controller.dart';
import '../domain/app_user.dart';

/// The photo at [path] (as given in `profile.avatarUrl`; it includes a version, so a new photo is a new
/// key). Null if it cannot be loaded, in which case initials are shown. Dropped when no longer displayed.
final avatarBytesProvider =
    FutureProvider.autoDispose.family<Uint8List?, String>((ref, path) async {
  try {
    return await ref.watch(userRepositoryProvider).downloadPhoto(path);
  } on ApiException {
    return null;
  }
});

/// A person's avatar: their photo if they have one and it loads, otherwise initials.
class UserAvatar extends ConsumerWidget {
  const UserAvatar(
      {super.key, required this.user, this.size = 40, this.showBadge = true});

  final AppUser user;
  final double size;

  /// Show the "approved by company" badge when the company has accepted this person.
  final bool showBadge;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final path = user.profile.avatarUrl;
    final bytes =
        path == null ? null : ref.watch(avatarBytesProvider(path)).valueOrNull;
    return AppAvatar(
      name: user.displayName,
      size: size,
      verified: showBadge && user.companyApproved,
      image: bytes == null ? null : MemoryImage(bytes),
    );
  }
}
