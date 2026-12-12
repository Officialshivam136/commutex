import 'package:material_ui/material_ui.dart';

/// Spacing scale (4pt grid).
class Space {
  static const double xs = 4,
      sm = 8,
      md = 12,
      lg = 16,
      xl = 24,
      xxl = 32,
      xxxl = 48;
}

class Radii {
  static const double sm = 8, md = 12, lg = 16, xl = 24, pill = 999;
  static BorderRadius get card => BorderRadius.circular(lg);
  static BorderRadius get control => BorderRadius.circular(md);
}

class Motion {
  static const Duration fast = Duration(milliseconds: 120);
  static const Duration base = Duration(milliseconds: 220);
  static const Duration slow = Duration(milliseconds: 360);
  static const Curve curve = Curves.easeOutCubic;
}

/// Semantic colour roles. One accent, neutral surfaces, three status colours.
@immutable
class AppColors extends ThemeExtension<AppColors> {
  const AppColors({
    required this.background,
    required this.surface,
    required this.surfaceAlt,
    required this.border,
    required this.text,
    required this.textMuted,
    required this.accent,
    required this.onAccent,
    required this.accentSoft,
    required this.success,
    required this.warning,
    required this.danger,
    required this.info,
  });

  final Color background, surface, surfaceAlt, border, text, textMuted;
  final Color accent, onAccent, accentSoft, success, warning, danger, info;

  static const light = AppColors(
    background: Color(0xFFF7F8FA),
    surface: Color(0xFFFFFFFF),
    surfaceAlt: Color(0xFFF0F2F5),
    border: Color(0xFFE4E7EC),
    text: Color(0xFF101828),
    textMuted: Color(0xFF667085),
    accent: Color(0xFF0F8F6E),
    onAccent: Color(0xFFFFFFFF),
    accentSoft: Color(0xFFE3F5EE),
    success: Color(0xFF067647),
    warning: Color(0xFFB54708),
    danger: Color(0xFFD92D20),
    info: Color(0xFF1570EF),
  );

  static const dark = AppColors(
    background: Color(0xFF0C0F14),
    surface: Color(0xFF151A22),
    surfaceAlt: Color(0xFF1C222C),
    border: Color(0xFF2A323E),
    text: Color(0xFFF2F4F7),
    textMuted: Color(0xFF98A2B3),
    accent: Color(0xFF34C79A),
    onAccent: Color(0xFF05241B),
    accentSoft: Color(0xFF12332A),
    success: Color(0xFF47CD89),
    warning: Color(0xFFFDB022),
    danger: Color(0xFFF97066),
    info: Color(0xFF53B1FD),
  );

  @override
  AppColors copyWith() => this;

  @override
  AppColors lerp(ThemeExtension<AppColors>? other, double t) {
    if (other is! AppColors) return this;
    Color l(Color a, Color b) => Color.lerp(a, b, t)!;
    return AppColors(
      background: l(background, other.background),
      surface: l(surface, other.surface),
      surfaceAlt: l(surfaceAlt, other.surfaceAlt),
      border: l(border, other.border),
      text: l(text, other.text),
      textMuted: l(textMuted, other.textMuted),
      accent: l(accent, other.accent),
      onAccent: l(onAccent, other.onAccent),
      accentSoft: l(accentSoft, other.accentSoft),
      success: l(success, other.success),
      warning: l(warning, other.warning),
      danger: l(danger, other.danger),
      info: l(info, other.info),
    );
  }
}

extension AppColorsContext on BuildContext {
  AppColors get colors => Theme.of(this).extension<AppColors>()!;
}
