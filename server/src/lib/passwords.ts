/**
 * Passwords people choose far too often. Length rules alone accept "password1234"; this closes that gap. The list is short on
 * purpose (the worst offenders and their usual dressings): it is not a substitute for a long, unique password.
 */
const COMMON = new Set(
  (
    'password passw0rd passcode letmein welcome admin administrator login qwerty qwertyuiop qwertyui asdfgh asdfghjkl zxcvbn zxcvbnm ' +
    'abc123 abcdef abcd1234 iloveyou monkey dragon master shadow sunshine princess football baseball cricket starwars superman batman ' +
    'trustno1 changeme secret default guest root test testing temp temporary summer winter spring autumn india bangalore bengaluru ' +
    'mumbai delhi chennai hyderabad pune kolkata company office work employee commute commutex acme google microsoft apple ' +
    'hello hellohello freedom whatever michael jennifer jordan harley ranger buster soccer hockey killer pepper joshua maggie ' +
    '123456 1234567 12345678 123456789 1234567890 111111 000000 123123 654321 987654321 112233 121212 666666 696969 7777777'
  ).split(' '),
);

const LEET: Record<string, string> = { '@': 'a', '4': 'a', '0': 'o', $: 's', '5': 's', '3': 'e', '1': 'l', '!': 'i' };

/** True if the password is, or is a small variation of, a commonly used one. */
export function isCommonPassword(password: string): boolean {
  const lower = password.toLowerCase();
  const plain = lower.replace(/[^a-z0-9]/g, '');
  // The word without digits or symbols around it ("Welcome@2026" -> "welcome"), then with look-alike characters
  // undone ("p@ssw0rd" -> "password").
  const core = lower.replace(/^[\d\W_]+/, '').replace(/[\d\W_]+$/, '');
  const candidates = [
    plain,
    plain.replace(/\d+$/, ''),
    core.replace(/[^a-z0-9]/g, ''),
    [...core]
      .map((c) => LEET[c] ?? c)
      .join('')
      .replace(/[^a-z0-9]/g, ''),
  ];
  for (const c of candidates) {
    if (c.length >= 4 && COMMON.has(c)) return true;
  }
  // Keyboard and number runs.
  return /^(?:0123456789|1234567890|qwertyuiop|asdfghjkl|zxcvbnm)/.test(plain) || /^(\d)\1{5,}$/.test(plain);
}
