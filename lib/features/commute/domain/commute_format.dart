/// Plain-language formatting of commute times and days. Pure functions, no locale or context needed.

const _dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

String dayName(int isoWeekday) => _dayNames[isoWeekday - 1];

/// 510 -> "8:30 AM", 0 -> "12:00 AM", 780 -> "1:00 PM".
String formatClock(int minutes) {
  final h24 = (minutes ~/ 60) % 24;
  final m = minutes % 60;
  final period = h24 < 12 ? 'AM' : 'PM';
  final h12 = h24 % 12 == 0 ? 12 : h24 % 12;
  return '$h12:${m.toString().padLeft(2, '0')} $period';
}

/// "8:30 – 9:15 AM" when both ends share AM/PM, otherwise "11:30 AM – 12:15 PM".
String formatWindow(int startMin, int endMin) {
  final start = formatClock(startMin);
  final end = formatClock(endMin);
  if (start.substring(start.length - 2) == end.substring(end.length - 2)) {
    return '${start.substring(0, start.length - 3)} – $end';
  }
  return '$start – $end';
}

/// [1,2,3,4,5] -> "Mon–Fri", [1..7] -> "Every day", [6,7] -> "Weekends", [1,3,5] -> "Mon, Wed, Fri".
String weekdaySummary(List<int> days) {
  final sorted = ({...days}.toList()..sort());
  if (sorted.isEmpty) return 'No days';
  if (sorted.length == 7) return 'Every day';
  if (sorted.length == 2 && sorted[0] == 6 && sorted[1] == 7) return 'Weekends';

  final contiguous = sorted.last - sorted.first == sorted.length - 1;
  if (contiguous && sorted.length >= 3) {
    return '${dayName(sorted.first)}–${dayName(sorted.last)}';
  }
  return sorted.map(dayName).join(', ');
}
