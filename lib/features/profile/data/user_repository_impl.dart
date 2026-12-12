import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../domain/app_user.dart';
import '../domain/jpeg.dart';
import '../domain/user_repository.dart';

class UserRepositoryImpl implements UserRepository {
  UserRepositoryImpl(this._api);

  final ApiClient _api;

  Future<T> _guard<T>(Future<T> Function() call) async {
    try {
      return await call();
    } on DioException catch (e) {
      throw ApiException.from(e);
    }
  }

  AppUser _user(Map<String, dynamic> body) =>
      AppUser.fromJson(Map<String, dynamic>.from(body['user'] as Map));

  @override
  Future<AppUser> me() => _guard(() async {
        final res = await _api.dio.get<Map<String, dynamic>>('/auth/me');
        if (res.data!['user'] == null) {
          throw const ApiException(
              code: 'UNAUTHENTICATED',
              message: 'Please sign in again.',
              statusCode: 401);
        }
        return _user(res.data!);
      });

  @override
  Future<AppUser> updateProfile(ProfileUpdate update) => _guard(() async {
        final res = await _api.dio
            .patch<Map<String, dynamic>>('/me', data: update.toJson());
        return _user(res.data!);
      });

  @override
  Future<DateTime> requestDeletion({required String password}) =>
      _guard(() async {
        final res = await _api.dio.post<Map<String, dynamic>>('/me/delete',
            data: {'password': password});
        return DateTime.parse(res.data!['deletionScheduledFor'] as String)
            .toLocal();
      });

  @override
  Future<AppUser> cancelDeletion() => _guard(() async {
        final res = await _api.dio.post<Map<String, dynamic>>('/me/keep');
        return _user(res.data!);
      });

  @override
  Future<AppUser> uploadPhoto(Uint8List bytes, String contentType) =>
      _guard(() async {
        // The server takes a JPEG without camera data (which can include GPS). Strip it here.
        if (!isJpeg(bytes)) {
          throw const ApiException(
              code: 'INVALID_IMAGE', message: 'Choose a JPEG photo.');
        }
        final clean = stripJpegMetadata(bytes);
        final res = await _api.dio.put<Map<String, dynamic>>(
          '/me/photo',
          data: {'dataUrl': 'data:image/jpeg;base64,${base64Encode(clean)}'},
        );
        return _user(res.data!);
      });

  @override
  Future<AppUser> removePhoto() => _guard(() async {
        final res = await _api.dio.delete<Map<String, dynamic>>('/me/photo');
        return _user(res.data!);
      });

  @override
  Future<Uint8List> downloadPhoto(String path) => _guard(() async {
        // The server gives paths like /api/users/<id>/photo?v=..., but the client's base already ends in /api.
        final relative = path.startsWith('/api/') ? path.substring(4) : path;
        final res = await _api.dio.get<List<int>>(relative,
            options: Options(responseType: ResponseType.bytes));
        return Uint8List.fromList(res.data!);
      });
}
