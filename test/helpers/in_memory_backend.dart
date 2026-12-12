import 'dart:typed_data';

import 'package:commutex/core/network/api_exception.dart';
import 'package:commutex/features/auth/domain/auth_repository.dart';
import 'package:commutex/features/profile/domain/app_user.dart';
import 'package:commutex/features/profile/domain/user_repository.dart';

import 'fakes.dart';

class _Account {
  _Account(this.email, this.password);

  final String email;
  String password;
  bool verified = false;
  bool approved = false;
  bool deletionPending = false;
  bool needsApproval = false;
  bool hasPhoto = false;
  String? fullName;
  String? designation;
  CommuteMode? mode;
  String? phone;
  EmergencyContact? contact;

  bool get completed => fullName != null && mode != null;

  AppUser toUser() {
    final status = deletionPending
        ? 'DELETION_PENDING'
        : !verified
            ? 'PENDING_EMAIL'
            : approved
                ? 'ACTIVE'
                : 'PENDING_APPROVAL';
    return AppUser.fromJson(userJson(
      email: email,
      status: status,
      emailVerified: verified,
      companyApproved: approved,
      approvalMethod: approved ? 'DOMAIN_EMAIL' : null,
      completed: completed,
      fullName: fullName,
      commuteMode: mode?.api,
      designation: designation,
      phone: phone,
      emergencyContact: contact == null
          ? null
          : {'name': contact!.name, 'phone': contact!.phone},
      deletionScheduledFor: deletionPending ? '2026-12-01T10:00:00.000Z' : null,
      avatarUrl: hasPhoto ? '/users/user-1/avatar?v=abc' : null,
    ));
  }
}

/// A tiny stateful stand-in for the server, enforcing the rules the real one does (supported
/// company domain, code check, approval policy, deletion grace period). Lets widget tests walk a
/// whole journey across screens.
class InMemoryBackend implements AuthRepository, UserRepository {
  InMemoryBackend({this.requireApproval = false});

  static const goodCode = '123456';
  final bool requireApproval;
  final Map<String, _Account> _accounts = {};
  _Account? _session; // who is signed in (the "stored session")
  final List<String> events = [];

  /// What an admin clicking "Approve" does.
  void approve(String email) => _accounts[email]!.approved = true;

  // -- AuthRepository -----------------------------------------------------------------------------

  @override
  Future<void> register(
      {required String email, required String password}) async {
    events.add('register');
    if (!email.endsWith('@acme.test')) {
      throw const ApiException(
          code: 'COMPANY_NOT_SUPPORTED',
          message: "Your company isn't on CommuteX yet.",
          statusCode: 422);
    }
    final existing = _accounts[email];
    if (existing != null && existing.verified) {
      return; // identical response, no information leaked
    }
    (_accounts[email] ??= _Account(email, password)).password = password;
  }

  @override
  Future<void> resendCode(String email) async => events.add('resendCode');

  @override
  Future<AppUser> verifyEmail(
      {required String email, required String code}) async {
    events.add('verifyEmail');
    final a = _accounts[email];
    if (a == null || code != goodCode) {
      throw const ApiException(
          code: 'INVALID_CODE',
          message: 'That code is not correct.',
          statusCode: 400);
    }
    a
      ..verified = true
      ..approved = !requireApproval;
    _session = a;
    return a.toUser();
  }

  @override
  Future<AppUser> login(
      {required String email, required String password}) async {
    events.add('login');
    final a = _accounts[email];
    if (a == null || a.password != password) {
      throw const ApiException(
          code: 'INVALID_CREDENTIALS',
          message: 'Email or password is incorrect.',
          statusCode: 401);
    }
    if (!a.verified) {
      throw const ApiException(
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Verify your work email.',
          statusCode: 403);
    }
    _session = a;
    return a.toUser();
  }

  @override
  Future<void> forgotPassword(String email) async =>
      events.add('forgotPassword');

  @override
  Future<void> resetPassword(
      {required String email,
      required String code,
      required String newPassword}) async {
    events.add('resetPassword');
    if (code != goodCode) {
      throw const ApiException(
          code: 'INVALID_CODE',
          message: 'That code is not correct.',
          statusCode: 400);
    }
    _accounts[email]?.password = newPassword;
    _session = null;
  }

  @override
  Future<void> logout() async {
    events.add('logout');
    _session = null;
  }

  @override
  Future<void> clearLocalSession() async => events.add('clearLocalSession');

  @override
  Future<AppUser?> restoreSession() async => _session?.toUser();

  // -- UserRepository -----------------------------------------------------------------------------

  _Account get _me =>
      _session ??
      (throw const ApiException(
          code: 'UNAUTHENTICATED', message: 'Sign in', statusCode: 401));

  @override
  Future<AppUser> me() async => _me.toUser();

  @override
  Future<AppUser> updateProfile(ProfileUpdate update) async {
    final a = _me;
    events.add('updateProfile');
    if (update.fullName != null) a.fullName = update.fullName;
    if (update.commuteMode != null) a.mode = update.commuteMode;
    if (update.clearDesignation) a.designation = null;
    if (update.designation != null) a.designation = update.designation;
    if (update.clearPhone) a.phone = null;
    if (update.phone != null) a.phone = update.phone;
    if (update.clearEmergencyContact) a.contact = null;
    if (update.emergencyContact != null) a.contact = update.emergencyContact;
    return a.toUser();
  }

  @override
  Future<DateTime> requestDeletion({required String password}) async {
    final a = _me;
    if (a.password != password) {
      throw const ApiException(
          code: 'INVALID_CREDENTIALS',
          message: 'That password is not correct.',
          statusCode: 403);
    }
    events.add('requestDeletion');
    a.deletionPending = true;
    _session = null; // the server signs every device out
    return DateTime(2026, 12, 1);
  }

  @override
  Future<AppUser> cancelDeletion() async {
    final a = _me;
    events.add('cancelDeletion');
    a.deletionPending = false;
    return a.toUser();
  }

  @override
  Future<AppUser> uploadPhoto(Uint8List bytes, String contentType) async {
    final a = _me;
    events.add('uploadPhoto');
    a.hasPhoto = true;
    return a.toUser();
  }

  @override
  Future<AppUser> removePhoto() async {
    final a = _me;
    events.add('removePhoto');
    a.hasPhoto = false;
    return a.toUser();
  }

  @override
  Future<Uint8List> downloadPhoto(String path) async => tinyPng;
}
