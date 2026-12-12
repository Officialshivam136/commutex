import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Where the session cookie value lives between app launches. The server hands out one opaque
/// session token (the `cx_session` cookie); the app keeps it and sends it back.
abstract class TokenStorage {
  Future<String?> readSession();
  Future<void> saveSession(String token);
  Future<void> clear();
}

/// Android Keystore-backed (EncryptedSharedPreferences) and iOS Keychain storage.
/// The token is never written to ordinary shared preferences or logged.
class SecureTokenStorage implements TokenStorage {
  SecureTokenStorage([FlutterSecureStorage? storage])
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(encryptedSharedPreferences: true),
              iOptions: IOSOptions(
                  accessibility:
                      KeychainAccessibility.first_unlock_this_device),
            );

  static const _sessionKey = 'commutex.session';
  final FlutterSecureStorage _storage;

  @override
  Future<String?> readSession() => _storage.read(key: _sessionKey);

  @override
  Future<void> saveSession(String token) =>
      _storage.write(key: _sessionKey, value: token);

  @override
  Future<void> clear() => _storage.delete(key: _sessionKey);
}

/// For tests.
class MemoryTokenStorage implements TokenStorage {
  String? session;

  @override
  Future<String?> readSession() async => session;

  @override
  Future<void> saveSession(String token) async => session = token;

  @override
  Future<void> clear() async => session = null;
}
