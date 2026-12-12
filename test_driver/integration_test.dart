import 'dart:io';

import 'package:integration_test/integration_test_driver_extended.dart';

/// Runs on the computer while the test runs on the emulator; saves each screenshot the test takes.
Future<void> main() => integrationDriver(
      onScreenshot: (String name, List<int> bytes,
          [Map<String, Object?>? args]) async {
        final file = File('.tmp/shots/$name.png');
        await file.create(recursive: true);
        await file.writeAsBytes(bytes);
        return true;
      },
    );
