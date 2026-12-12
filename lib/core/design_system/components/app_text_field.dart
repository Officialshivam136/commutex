import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../tokens.dart';

/// Labelled text field. The label sits above the field (always visible, never a floating hint).
class AppTextField extends StatelessWidget {
  const AppTextField({
    super.key,
    required this.label,
    this.controller,
    this.hint,
    this.helper,
    this.errorText,
    this.keyboardType,
    this.obscure = false,
    this.prefixIcon,
    this.suffix,
    this.onChanged,
    this.onSubmitted,
    this.textInputAction,
    this.autofillHints,
    this.focusNode,
    this.enabled = true,
    this.autofocus = false,
    this.maxLength,
    this.textCapitalization = TextCapitalization.none,
    this.inputFormatters,
    this.autocorrect = true,
    this.fieldKey,
  });

  final String label;
  final TextEditingController? controller;
  final String? hint, helper, errorText;
  final TextInputType? keyboardType;
  final bool obscure;
  final IconData? prefixIcon;
  final Widget? suffix;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final TextInputAction? textInputAction;
  final Iterable<String>? autofillHints;
  final FocusNode? focusNode;
  final bool enabled;
  final bool autofocus;
  final int? maxLength;
  final TextCapitalization textCapitalization;
  final List<TextInputFormatter>? inputFormatters;
  final bool autocorrect;
  final Key? fieldKey;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: Theme.of(context).textTheme.labelMedium),
        const SizedBox(height: Space.sm - 2),
        TextField(
          key: fieldKey,
          controller: controller,
          focusNode: focusNode,
          keyboardType: keyboardType,
          obscureText: obscure,
          enabled: enabled,
          autofocus: autofocus,
          maxLength: maxLength,
          autocorrect: autocorrect && !obscure,
          enableSuggestions: !obscure,
          textCapitalization: textCapitalization,
          inputFormatters: inputFormatters,
          onChanged: onChanged,
          onSubmitted: onSubmitted,
          textInputAction: textInputAction,
          autofillHints: autofillHints,
          decoration: InputDecoration(
            hintText: hint,
            errorText: errorText,
            counterText: '',
            prefixIcon: prefixIcon == null
                ? null
                : Icon(prefixIcon, size: 20, color: c.textMuted),
            suffixIcon: suffix,
          ),
        ),
        if (helper != null && errorText == null)
          Padding(
            padding: const EdgeInsets.only(top: Space.xs + 2),
            child: Text(helper!, style: Theme.of(context).textTheme.bodySmall),
          ),
      ],
    );
  }
}

/// [AppTextField] for passwords, with a show/hide toggle.
class PasswordField extends StatefulWidget {
  const PasswordField({
    super.key,
    required this.label,
    this.controller,
    this.errorText,
    this.helper,
    this.onChanged,
    this.onSubmitted,
    this.textInputAction,
    this.autofillHints = const [AutofillHints.password],
    this.enabled = true,
    this.fieldKey,
  });

  final String label;
  final TextEditingController? controller;
  final String? errorText;
  final String? helper;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final TextInputAction? textInputAction;
  final Iterable<String> autofillHints;
  final bool enabled;
  final Key? fieldKey;

  @override
  State<PasswordField> createState() => _PasswordFieldState();
}

class _PasswordFieldState extends State<PasswordField> {
  bool _visible = false;

  @override
  Widget build(BuildContext context) {
    return AppTextField(
      fieldKey: widget.fieldKey,
      label: widget.label,
      controller: widget.controller,
      errorText: widget.errorText,
      helper: widget.helper,
      obscure: !_visible,
      prefixIcon: Icons.lock_outline,
      enabled: widget.enabled,
      onChanged: widget.onChanged,
      onSubmitted: widget.onSubmitted,
      textInputAction: widget.textInputAction,
      autofillHints: widget.autofillHints,
      suffix: IconButton(
        tooltip: _visible ? 'Hide password' : 'Show password',
        icon: Icon(
            _visible
                ? Icons.visibility_off_outlined
                : Icons.visibility_outlined,
            size: 20),
        onPressed: () => setState(() => _visible = !_visible),
      ),
    );
  }
}
