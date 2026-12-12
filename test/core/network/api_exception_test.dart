import 'package:commutex/core/network/api_exception.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';

DioException _dio(DioExceptionType type, {int? status, Object? data}) {
  final options = RequestOptions(path: '/x');
  return DioException(
    requestOptions: options,
    type: type,
    response: status == null
        ? null
        : Response(requestOptions: options, statusCode: status, data: data),
  );
}

void main() {
  group('ApiException.from', () {
    test('reads the standard error envelope', () {
      final e = ApiException.from(
          _dio(DioExceptionType.badResponse, status: 429, data: {
        'error': {'code': 'ACCOUNT_LOCKED', 'message': 'Slow down'},
        'requestId': 'r1',
      }));
      expect(e.code, 'ACCOUNT_LOCKED');
      expect(e.message, 'Slow down');
      expect(e.statusCode, 429);
      expect(e.isNetwork, isFalse);
    });

    test('reads field-level validation details', () {
      final e = ApiException.from(
          _dio(DioExceptionType.badResponse, status: 400, data: {
        'error': {
          'code': 'VALIDATION_FAILED',
          'message': 'Some fields need attention.',
          'fields': [
            {'field': 'email', 'message': 'email must be an email'},
            {
              'field': 'emergencyContact.phone',
              'message': 'phone must be 10 to 15 digits'
            },
            {'field': 'emergencyContact.phone', 'message': 'second'},
          ],
        },
      }));
      expect(e.fieldErrors, hasLength(2));
      expect(e.messageFor('email'), 'email must be an email');
      expect(e.messageFor('emergencyContact.phone'),
          'phone must be 10 to 15 digits');
      expect(e.messageFor('missing'), isNull);
    });

    test('treats timeouts and connection failures as network errors', () {
      for (final type in [
        DioExceptionType.connectionTimeout,
        DioExceptionType.sendTimeout,
        DioExceptionType.receiveTimeout,
        DioExceptionType.connectionError,
        DioExceptionType.badCertificate,
      ]) {
        final e = ApiException.from(_dio(type));
        expect(e.isNetwork, isTrue, reason: '$type');
        expect(e.message, contains('Check your connection'));
      }
    });

    test(
        'maps an error without an envelope to a generic failure carrying the status',
        () {
      final e = ApiException.from(_dio(DioExceptionType.badResponse,
          status: 502, data: '<html>Bad gateway</html>'));
      expect(e.code, ApiException.unknownCode);
      expect(e.statusCode, 502);
      expect(e.message, isNot(contains('html')));
    });

    test('passes ApiException through and wraps anything else', () {
      const original = ApiException(code: 'X', message: 'y');
      expect(ApiException.from(original), same(original));
      expect(
          ApiException.from(StateError('boom')).code, ApiException.unknownCode);
    });
  });
}
