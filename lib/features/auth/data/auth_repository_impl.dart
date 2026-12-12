import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/network/token_storage.dart';
import '../../profile/domain/app_user.dart';
import '../domain/auth_repository.dart';

class AuthRepositoryImpl implements AuthRepository {
  AuthRepositoryImpl(this._api, this._tokens);

  final ApiClient _api;
  final TokenStorage _tokens;

  Dio get _dio => _api.dio;

  /// Runs [call], converting transport errors to [ApiException].
  Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on DioException catch (e) {
      throw ApiException.from(e);
    }
  }

  // The session cookie in these responses is stored by the client's interceptor.

  @override
  Future<void> register({required String email, required String password}) =>
      _guard(() async {
        await _dio.post<void>('/auth/register',
            data: {'email': email, 'password': password});
      });

  @override
  Future<void> resendCode(String email) => _guard(() async {
        await _dio.post<void>('/auth/resend-code', data: {'email': email});
      });

  @override
  Future<AppUser> verifyEmail({required String email, required String code}) =>
      _guard(() async {
        final res = await _dio.post<Map<String, dynamic>>('/auth/verify-email',
            data: {'email': email, 'code': code});
        return AppUser.fromJson(
            Map<String, dynamic>.from(res.data!['user'] as Map));
      });

  @override
  Future<AppUser> login({required String email, required String password}) =>
      _guard(() async {
        final res = await _dio.post<Map<String, dynamic>>('/auth/login',
            data: {'email': email, 'password': password});
        return AppUser.fromJson(
            Map<String, dynamic>.from(res.data!['user'] as Map));
      });

  @override
  Future<void> forgotPassword(String email) => _guard(() async {
        await _dio.post<void>('/auth/forgot-password', data: {'email': email});
      });

  @override
  Future<void> resetPassword(
          {required String email,
          required String code,
          required String newPassword}) =>
      _guard(() async {
        await _dio.post<void>('/auth/reset-password',
            data: {'email': email, 'code': code, 'newPassword': newPassword});
      });

  @override
  Future<void> logout() async {
    try {
      await _dio.post<void>('/auth/logout');
    } on DioException {
      // Offline or already gone: the local session is wiped below either way.
    }
    await _tokens.clear();
  }

  @override
  Future<void> clearLocalSession() => _tokens.clear();

  @override
  Future<AppUser?> restoreSession() async {
    // In a browser the cookie is invisible to the app, so always ask the server.
    try {
      final res = await _dio.get<Map<String, dynamic>>('/auth/me');
      final user = res.data!['user'];
      if (user == null) {
        await _tokens.clear();
        return null;
      }
      return AppUser.fromJson(Map<String, dynamic>.from(user as Map));
    } on DioException catch (e) {
      throw ApiException.from(
          e); // offline or server trouble: let the caller offer a retry
    }
  }
}
