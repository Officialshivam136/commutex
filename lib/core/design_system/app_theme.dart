import 'package:cupertino_ui/cupertino_ui.dart'
    show CupertinoPageTransitionsBuilder;
import 'package:material_ui/material_ui.dart';
import 'package:google_fonts/google_fonts.dart';

import 'tokens.dart';

/// Material 3 theme built from [AppColors]. Set [brandFont] false in tests
/// (avoids network font fetching).
class AppTheme {
  static ThemeData light({bool brandFont = true}) =>
      _build(AppColors.light, Brightness.light, brandFont);
  static ThemeData dark({bool brandFont = true}) =>
      _build(AppColors.dark, Brightness.dark, brandFont);

  static ThemeData _build(AppColors c, Brightness b, bool brandFont) {
    final scheme = ColorScheme(
      brightness: b,
      primary: c.accent,
      onPrimary: c.onAccent,
      secondary: c.accent,
      onSecondary: c.onAccent,
      error: c.danger,
      onError: Colors.white,
      surface: c.surface,
      onSurface: c.text,
      surfaceContainerHighest: c.surfaceAlt,
      outline: c.border,
    );
    var text = _textTheme(c);
    if (brandFont) text = GoogleFonts.interTextTheme(text);
    return ThemeData(
      useMaterial3: true,
      brightness: b,
      colorScheme: scheme,
      scaffoldBackgroundColor: c.background,
      textTheme: text,
      extensions: [c],
      dividerTheme: DividerThemeData(color: c.border, space: 1, thickness: 1),
      appBarTheme: AppBarTheme(
        backgroundColor: c.background,
        foregroundColor: c.text,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: text.titleLarge,
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: c.surface,
        indicatorColor: c.accentSoft,
        elevation: 0,
        height: 68,
        labelTextStyle: WidgetStatePropertyAll(text.labelSmall),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: c.surface,
        contentPadding: const EdgeInsets.symmetric(
            horizontal: Space.lg, vertical: Space.md + 2),
        border: OutlineInputBorder(
            borderRadius: Radii.control,
            borderSide: BorderSide(color: c.border)),
        enabledBorder: OutlineInputBorder(
            borderRadius: Radii.control,
            borderSide: BorderSide(color: c.border)),
        focusedBorder: OutlineInputBorder(
            borderRadius: Radii.control,
            borderSide: BorderSide(color: c.accent, width: 1.6)),
        errorBorder: OutlineInputBorder(
            borderRadius: Radii.control,
            borderSide: BorderSide(color: c.danger)),
        focusedErrorBorder: OutlineInputBorder(
            borderRadius: Radii.control,
            borderSide: BorderSide(color: c.danger, width: 1.6)),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: c.text,
        contentTextStyle: text.bodyMedium?.copyWith(color: c.background),
        shape: RoundedRectangleBorder(borderRadius: Radii.control),
      ),
      pageTransitionsTheme: const PageTransitionsTheme(builders: {
        TargetPlatform.android: FadeUpwardsPageTransitionsBuilder(),
        TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
      }),
    );
  }

  static TextTheme _textTheme(AppColors c) {
    TextStyle s(double size, FontWeight w,
            {double? h, double ls = 0, Color? color}) =>
        TextStyle(
            fontSize: size,
            fontWeight: w,
            height: h,
            letterSpacing: ls,
            color: color ?? c.text);
    return TextTheme(
      displaySmall: s(32, FontWeight.w700, h: 1.15, ls: -0.8),
      headlineMedium: s(26, FontWeight.w700, h: 1.2, ls: -0.5),
      headlineSmall: s(22, FontWeight.w700, h: 1.25, ls: -0.3),
      titleLarge: s(20, FontWeight.w600, h: 1.3, ls: -0.2),
      titleMedium: s(16, FontWeight.w600, h: 1.35),
      titleSmall: s(14, FontWeight.w600, h: 1.35),
      bodyLarge: s(16, FontWeight.w400, h: 1.5),
      bodyMedium: s(14, FontWeight.w400, h: 1.5),
      bodySmall: s(12, FontWeight.w400, h: 1.4, color: c.textMuted),
      labelLarge: s(14, FontWeight.w600, h: 1.2),
      labelMedium: s(12, FontWeight.w600, h: 1.2),
      labelSmall: s(11, FontWeight.w500, h: 1.2, ls: 0.2),
    );
  }
}
