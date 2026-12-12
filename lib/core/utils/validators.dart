/// Client-side checks that mirror the server's rules, so people get instant feedback.
/// The server remains the authority: it re-validates everything and also rejects common passwords.
class Validators {
  const Validators._();

  static final _email = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]{2,}$');
  static final _hasLetter = RegExp(r'\p{L}', unicode: true);
  static final _controlChars = RegExp(r'\p{C}', unicode: true);
  static final _phone = RegExp(r'^\+?[0-9]{10,15}$');

  /// Trims and collapses internal whitespace, as the server does.
  static String collapse(String v) => v.trim().replaceAll(RegExp(r'\s+'), ' ');

  /// Removes spaces, dashes and brackets from a phone number.
  static String normalizePhone(String v) =>
      v.replaceAll(RegExp(r'[\s\-()]'), '');

  static String? email(String? v) {
    final value = (v ?? '').trim();
    if (value.isEmpty) return 'Enter your work email.';
    if (value.length > 254 || !_email.hasMatch(value)) {
      return 'Enter a valid email address.';
    }
    return null;
  }

  static String? fullName(String? v) {
    final value = collapse(v ?? '');
    if (value.isEmpty) return 'Enter your full name.';
    if (value.length < 2) return 'Name must be at least 2 characters.';
    if (value.length > 80) return 'Name must be 80 characters or fewer.';
    if (!_hasLetter.hasMatch(value) || _controlChars.hasMatch(value)) {
      return 'Enter a valid name.';
    }
    return null;
  }

  static String? designation(String? v) {
    if (collapse(v ?? '').length > 80) {
      return 'Keep this to 80 characters or fewer.';
    }
    return null;
  }

  /// Optional field: empty is fine.
  static String? optionalPhone(String? v) {
    final value = normalizePhone(v ?? '');
    if (value.isEmpty) return null;
    return _phone.hasMatch(value)
        ? null
        : 'Enter 10 to 15 digits, optionally starting with +.';
  }

  static String? emergencyName(String? v) {
    final value = collapse(v ?? '');
    if (value.isEmpty) return null;
    return fullName(value) == null ? null : 'Enter a valid name.';
  }

  /// Live checklist for the password field. Server-side rules also reject common passwords.
  static List<PasswordRule> passwordRules(String password, String email) {
    final local = email.split('@').first.toLowerCase();
    final containsEmailName =
        local.length >= 4 && password.toLowerCase().contains(local);
    return [
      PasswordRule('At least 10 characters', password.length >= 10),
      PasswordRule('Not made of one or two repeated characters',
          password.isNotEmpty && password.split('').toSet().length > 2),
      PasswordRule('Does not contain your email name',
          password.isNotEmpty && !containsEmailName),
    ];
  }

  static bool passwordAcceptable(String password, String email) =>
      password.length <= 128 &&
      passwordRules(password, email).every((r) => r.met);
}

class PasswordRule {
  const PasswordRule(this.label, this.met);
  final String label;
  final bool met;
}
