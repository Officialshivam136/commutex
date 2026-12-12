import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../tokens.dart';

/// Six-digit code entry shown as separate boxes. A single transparent text field sits on top, so
/// typing, pasting and the platform's one-time-code autofill all work normally.
class OtpField extends StatefulWidget {
  const OtpField({
    super.key,
    required this.controller,
    required this.onCompleted,
    this.length = 6,
    this.errorText,
    this.enabled = true,
    this.autofocus = true,
  });

  final TextEditingController controller;

  /// Called once each time the field becomes full.
  final ValueChanged<String> onCompleted;
  final int length;
  final String? errorText;
  final bool enabled;
  final bool autofocus;

  @override
  State<OtpField> createState() => _OtpFieldState();
}

class _OtpFieldState extends State<OtpField> {
  final _focus = FocusNode();
  bool _completedFired = false;

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_onChanged);
    _focus.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    widget.controller.removeListener(_onChanged);
    _focus.dispose();
    super.dispose();
  }

  void _onChanged() {
    final text = widget.controller.text;
    if (text.length == widget.length) {
      if (!_completedFired) {
        _completedFired = true;
        widget.onCompleted(text);
      }
    } else {
      _completedFired = false;
    }
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final text = widget.controller.text;
    final hasError = widget.errorText != null;
    final theme = Theme.of(context).textTheme;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Semantics(
          label: 'Verification code, ${widget.length} digits',
          textField: true,
          child: SizedBox(
            height: 56,
            child: Stack(
              children: [
                ExcludeSemantics(
                  child: Row(
                    children: [
                      for (var i = 0; i < widget.length; i++) ...[
                        if (i > 0) const SizedBox(width: Space.sm),
                        Expanded(
                          child: AnimatedContainer(
                            duration: Motion.fast,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: c.surface,
                              borderRadius: Radii.control,
                              border: Border.all(
                                color: hasError
                                    ? c.danger
                                    : (_focus.hasFocus &&
                                            i ==
                                                text.length.clamp(
                                                    0, widget.length - 1))
                                        ? c.accent
                                        : c.border,
                                width: (_focus.hasFocus &&
                                        i ==
                                            text.length
                                                .clamp(0, widget.length - 1))
                                    ? 2
                                    : 1,
                              ),
                            ),
                            child: Text(i < text.length ? text[i] : '',
                                style: theme.headlineSmall),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                Positioned.fill(
                  child: TextField(
                    controller: widget.controller,
                    focusNode: _focus,
                    enabled: widget.enabled,
                    autofocus: widget.autofocus,
                    keyboardType: TextInputType.number,
                    textInputAction: TextInputAction.done,
                    autofillHints: const [AutofillHints.oneTimeCode],
                    inputFormatters: [
                      FilteringTextInputFormatter.digitsOnly,
                      LengthLimitingTextInputFormatter(widget.length),
                    ],
                    showCursor: false,
                    enableSuggestions: false,
                    autocorrect: false,
                    style: const TextStyle(color: Colors.transparent),
                    cursorColor: Colors.transparent,
                    decoration: const InputDecoration(
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      disabledBorder: InputBorder.none,
                      filled: false,
                      counterText: '',
                      contentPadding: EdgeInsets.zero,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        if (hasError)
          Padding(
            padding: const EdgeInsets.only(top: Space.sm),
            child: Text(widget.errorText!,
                style: theme.bodySmall!.copyWith(color: c.danger)),
          ),
      ],
    );
  }
}
