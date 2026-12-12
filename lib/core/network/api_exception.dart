import 'package:dio/dio.dart';

/// One field-level validation problem reported by the server.
class FieldError {
  const FieldError(this.field, this.messages);
  final String field;
  final List<String> messages;
}

/// Every failure the UI has to handle, with the server's stable error [code].
/// Screens branch on [code], never on the human-readable [message].
class ApiException implements Exception {
  const ApiException({
    required this.code,
    required this.message,
    this.statusCode,
    this.fieldErrors = const [],
  });

  static const networkErrorCode = 'NETWORK_ERROR';
  static const unknownCode = 'UNKNOWN';

  final String code;
  final String message;
  final int? statusCode;
  final List<FieldError> fieldErrors;

  /// True when the server could not be reached at all (offline, DNS, timeout).
  bool get isNetwork => code == networkErrorCode;

  /// First message the server gave for [field], if any.
  String? messageFor(String field) {
    for (final f in fieldErrors) {
      if (f.field == field && f.messages.isNotEmpty) return f.messages.first;
    }
    return null;
  }

  factory ApiException.network() => const ApiException(
        code: networkErrorCode,
        message: "Can't reach CommuteX. Check your connection and try again.",
      );

  factory ApiException.unknown([int? statusCode]) => ApiException(
        code: unknownCode,
        message: 'Something went wrong. Please try again.',
        statusCode: statusCode,
      );

  /// Converts anything thrown by the HTTP layer into an [ApiException].
  factory ApiException.from(Object error) {
    if (error is ApiException) return error;
    if (error is DioException) return ApiException._fromDio(error);
    return ApiException.unknown();
  }

  factory ApiException._fromDio(DioException e) {
    final response = e.response;
    final data = response?.data;
    if (data is Map && data['error'] is Map) {
      final err = Map<String, dynamic>.from(data['error'] as Map);
      final fieldErrors = <FieldError>[];
      // The server sends `fields: [{field, message}]`; group the messages by field.
      final raw = err['fields'];
      if (raw is List) {
        final byField = <String, List<String>>{};
        for (final d in raw) {
          if (d is Map && d['field'] is String) {
            byField
                .putIfAbsent(d['field'] as String, () => [])
                .add(d['message'].toString());
          }
        }
        byField.forEach(
            (field, messages) => fieldErrors.add(FieldError(field, messages)));
      }
      return ApiException(
        code: err['code'] as String? ?? unknownCode,
        message: err['message'] as String? ??
            'Something went wrong. Please try again.',
        statusCode: response?.statusCode,
        fieldErrors: fieldErrors,
      );
    }
    switch (e.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.transformTimeout:
      case DioExceptionType.connectionError:
      case DioExceptionType.badCertificate:
        return ApiException.network();
      case DioExceptionType.cancel:
        return const ApiException(
            code: unknownCode, message: 'The request was cancelled.');
      case DioExceptionType.badResponse:
      case DioExceptionType.unknown:
        return response == null
            ? ApiException.network()
            : ApiException.unknown(response.statusCode);
    }
  }

  @override
  String toString() => 'ApiException($code, status: $statusCode): $message';
}
