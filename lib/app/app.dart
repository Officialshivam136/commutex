import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/design_system/design_system.dart';
import '../features/push/presentation/push_coordinator.dart';
import 'app_router.dart';

class CommuteXApp extends ConsumerWidget {
  /// [brandFont] false skips downloading the Inter font (used by tests).
  const CommuteXApp({super.key, this.brandFont = true});

  final bool brandFont;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return PushCoordinator(
      child: MaterialApp.router(
        title: 'CommuteX',
        debugShowCheckedModeBanner: false,
        theme: AppTheme.light(brandFont: brandFont),
        darkTheme: AppTheme.dark(brandFont: brandFont),
        themeMode: ThemeMode.system,
        routerConfig: ref.watch(routerProvider),
      ),
    );
  }
}
