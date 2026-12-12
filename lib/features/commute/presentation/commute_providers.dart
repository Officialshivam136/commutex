import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../data/commute_repository_impl.dart';
import '../domain/commute.dart';
import '../domain/commute_repository.dart';

final commuteRepositoryProvider = Provider<CommuteRepository>(
  (ref) => CommuteRepositoryImpl(ref.watch(apiClientProvider)),
);

/// My morning and evening commute. Invalidate after any change.
final commutePreferencesProvider =
    FutureProvider.autoDispose<List<CommutePreference>>(
  (ref) => ref.watch(commuteRepositoryProvider).list(),
);

/// Asks the person for a time of day. Returns minutes after midnight, or null if they cancel.
/// A provider so tests can answer instantly instead of driving the platform dialog.
typedef TimeChooser = Future<int?> Function(
    BuildContext context, int initialMinutes);

final timeChooserProvider = Provider<TimeChooser>((ref) {
  return (context, initial) async {
    final picked = await showTimePicker(
      context: context,
      initialTime: TimeOfDay(hour: initial ~/ 60, minute: initial % 60),
      helpText: 'Time in India Standard Time',
    );
    return picked == null ? null : picked.hour * 60 + picked.minute;
  };
});
