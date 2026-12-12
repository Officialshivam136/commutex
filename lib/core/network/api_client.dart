import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show kIsWeb;

import 'session_expiry_bus.dart';
import 'token_storage.dart';

/// Name of the session cookie the server sets.
const kSessionCookie = 'cx_session';

/// Dio configured for the CommuteX API: JSON, sane timeouts, and the server's cookie session.
///
/// The server authenticates with an HttpOnly `cx_session` cookie and requires every changing
/// request to carry `X-Requested-With: commutex`. In a browser the cookie jar does the rest. On
/// phones and desktop there is no jar, so this client reads the cookie from `Set-Cookie`, keeps it
/// in [TokenStorage], and sends it back itself.
class ApiClient {
  ApiClient({
    required String baseUrl,
    required TokenStorage tokens,
    SessionExpiryBus? expiryBus,
    HttpClientAdapter? adapter,
    bool? isWeb,
  }) {
    final web = isWeb ?? kIsWeb;
    dio = Dio(BaseOptions(
      baseUrl: baseUrl,
      connectTimeout: const Duration(seconds: 15),
      sendTimeout: const Duration(seconds: 20),
      receiveTimeout: const Duration(seconds: 20),
      contentType: Headers.jsonContentType,
      responseType: ResponseType.json,
      headers: {'Accept': 'application/json', 'X-Requested-With': 'commutex'},
      extra: {'withCredentials': true},
    ));
    if (adapter != null) dio.httpClientAdapter = adapter;
    dio.interceptors.add(SessionInterceptor(
        tokens: tokens, expiryBus: expiryBus, manageCookie: !web));
  }

  late final Dio dio;
}

/// Attaches the stored session, keeps it in step with the server's `Set-Cookie`, and tells the app
/// when the server says the session is gone.
class SessionInterceptor extends Interceptor {
  SessionInterceptor(
      {required this.tokens, this.expiryBus, this.manageCookie = true});

  final TokenStorage tokens;
  final SessionExpiryBus? expiryBus;

  /// False in a browser, which sends and stores the cookie by itself (and forbids setting it).
  final bool manageCookie;

  @override
  Future<void> onRequest(
      RequestOptions options, RequestInterceptorHandler handler) async {
    if (manageCookie) {
      final token = await tokens.readSession();
      if (token != null && token.isNotEmpty) {
        options.headers['Cookie'] = '$kSessionCookie=$token';
      }
    }
    handler.next(options);
  }

  @override
  Future<void> onResponse(
      Response<dynamic> response, ResponseInterceptorHandler handler) async {
    if (manageCookie) await _absorbCookie(response.headers.map['set-cookie']);
    handler.next(response);
  }

  @override
  Future<void> onError(
      DioException err, ErrorInterceptorHandler handler) async {
    if (manageCookie) {
      await _absorbCookie(err.response?.headers.map['set-cookie']);
    }
    final data = err.response?.data;
    final unauthenticated = err.response?.statusCode == 401 &&
        data is Map &&
        data['error'] is Map &&
        (data['error'] as Map)['code'] == 'UNAUTHENTICATED';
    if (unauthenticated) {
      await tokens.clear();
      expiryBus?.notifyExpired();
    }
    handler.next(err);
  }

  /// `cx_session=<token>; ...` stores the token; an empty value (the server clearing it) forgets it.
  Future<void> _absorbCookie(List<String>? setCookie) async {
    if (setCookie == null) return;
    for (final header in setCookie) {
      final pair = header.split(';').first.trim();
      if (!pair.startsWith('$kSessionCookie=')) continue;
      final value = pair.substring(kSessionCookie.length + 1);
      if (value.isEmpty) {
        await tokens.clear();
      } else {
        await tokens.saveSession(value);
      }
    }
  }
}
