import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app/app.dart';
import 'core/providers.dart';
import 'features/push/data/firebase_push_service.dart';
import 'features/push/presentation/push_providers.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  runApp(
    ProviderScope(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(prefs),
        // Push exists on phones only; without a Firebase config file it quietly turns itself off.
        if (!kIsWeb)
          pushServiceProvider.overrideWithValue(FirebasePushService()),
      ],
      child: const CommuteXApp(),
    ),
  );
}
