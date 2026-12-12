import 'package:commutex/core/config/app_config.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('release builds and plain http', () {
    test('a release build refuses http, ftp, empty and look-alike addresses',
        () {
      for (final bad in [
        'http://commute.example.com',
        'http://10.0.2.2:4000',
        'ftp://x',
        '',
        'httpss://x',
        'commute.example.com'
      ]) {
        expect(() => AppConfig.requireSecureForRelease(bad, release: true),
            throwsStateError,
            reason: bad);
      }
    });

    test('a release build accepts https, in any letter case', () {
      AppConfig.requireSecureForRelease('https://commute.example.com',
          release: true);
      AppConfig.requireSecureForRelease('HTTPS://commute.example.com',
          release: true);
    });

    test('a debug build may use http for a local server or the emulator', () {
      AppConfig.requireSecureForRelease('http://10.0.2.2:4000', release: false);
      AppConfig.requireSecureForRelease('http://localhost:4000',
          release: false);
    });
  });
}
