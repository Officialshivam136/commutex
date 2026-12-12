import 'package:commutex/core/utils/validators.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('email', () {
    test('accepts ordinary addresses, ignoring surrounding spaces', () {
      expect(Validators.email('priya@acme.com'), isNull);
      expect(Validators.email('  priya.sharma+pool@sub.acme.co.in '), isNull);
    });

    test('rejects empty and malformed addresses', () {
      expect(Validators.email(''), isNotNull);
      expect(Validators.email(null), isNotNull);
      for (final bad in [
        'priya',
        'priya@',
        '@acme.com',
        'priya@acme',
        'pri ya@acme.com',
        'a@b@c.com'
      ]) {
        expect(Validators.email(bad), isNotNull, reason: bad);
      }
      expect(Validators.email('${'a' * 250}@acme.com'), isNotNull);
    });
  });

  group('full name', () {
    test('accepts names from any script', () {
      expect(Validators.fullName('Priya Sharma'), isNull);
      expect(Validators.fullName('  Anand   Rao  '), isNull);
      expect(Validators.fullName('प्रिया शर्मा'), isNull);
      expect(Validators.fullName("Ng'ang'a"), isNull);
    });

    test('rejects empty, single-character, very long and letterless names', () {
      expect(Validators.fullName(''), isNotNull);
      expect(Validators.fullName(' A '), isNotNull);
      expect(Validators.fullName('x' * 81), isNotNull);
      expect(Validators.fullName('12345'), isNotNull);
      expect(Validators.fullName('Pri\u0000ya'), isNotNull);
    });
  });

  group('phone', () {
    test('is optional', () => expect(Validators.optionalPhone('  '), isNull));

    test('accepts 10 to 15 digits, with an optional + and common separators',
        () {
      expect(Validators.optionalPhone('9812345678'), isNull);
      expect(Validators.optionalPhone('+91 98123-45678'), isNull);
      expect(Validators.optionalPhone('(987) 654-3210'), isNull);
    });

    test('rejects other lengths and letters', () {
      expect(Validators.optionalPhone('12345'), isNotNull);
      expect(Validators.optionalPhone('9812345678901234'), isNotNull);
      expect(Validators.optionalPhone('98123abcde'), isNotNull);
    });

    test('normalises like the server', () {
      expect(Validators.normalizePhone('+91 (981) 234-5678'), '+919812345678');
    });
  });

  test('collapse trims and squeezes whitespace', () {
    expect(Validators.collapse('  Priya \t  Sharma\n'), 'Priya Sharma');
  });

  test('designation allows blank but caps the length', () {
    expect(Validators.designation(''), isNull);
    expect(Validators.designation('Senior Engineer'), isNull);
    expect(Validators.designation('x' * 81), isNotNull);
  });

  group('password rules', () {
    bool allMet(String p, [String email = 'priya.sharma@acme.com']) =>
        Validators.passwordRules(p, email).every((r) => r.met);

    test('a long passphrase meets every rule', () {
      expect(allMet('Sunrise-Commute-42'), isTrue);
      expect(
          Validators.passwordAcceptable('Sunrise-Commute-42', 'priya@acme.com'),
          isTrue);
    });

    test('too short, too repetitive, or containing the email name fail', () {
      expect(allMet('short-9ch'), isFalse);
      expect(allMet('abababababab'), isFalse);
      expect(allMet('my-priya.sharma-pw'), isFalse);
      expect(allMet(''), isFalse);
    });

    test('short email names are not treated as a giveaway', () {
      expect(allMet('abc-Sunrise-Commute', 'abc@acme.com'), isTrue);
    });

    test('over-long passwords are not acceptable', () {
      expect(Validators.passwordAcceptable('a1' * 70, 'x@y.com'), isFalse);
    });
  });
}
