import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../domain/safety.dart';
import 'safety_providers.dart';

/// Asks what happened and sends the report. Pops `true` once it has been sent. Owns its text controller, so it is
/// disposed only after the dialog has finished closing.
class ReportDialog extends ConsumerStatefulWidget {
  const ReportDialog(
      {super.key, this.subjectUserId, this.subjectName, this.rideId});

  /// The person the report is about, if any.
  final String? subjectUserId;
  final String? subjectName;
  final String? rideId;

  @override
  ConsumerState<ReportDialog> createState() => _ReportDialogState();
}

class _ReportDialogState extends ConsumerState<ReportDialog> {
  ReportCategory _category = ReportCategory.safety;
  final _details = TextEditingController();
  bool _busy = false;
  bool _submitted = false;
  String? _serverError;

  @override
  void dispose() {
    _details.dispose();
    super.dispose();
  }

  String? get _error {
    if (_serverError != null) return _serverError;
    if (_submitted && _details.text.trim().length < ReportDraft.minDetails) {
      return 'Tell us a little more (at least ${ReportDraft.minDetails} characters).';
    }
    return null;
  }

  Future<void> _send() async {
    setState(() {
      _submitted = true;
      _serverError = null;
    });
    if (_details.text.trim().length < ReportDraft.minDetails) return;
    setState(() => _busy = true);
    try {
      await ref.read(safetyRepositoryProvider).report(ReportDraft(
            category: _category,
            details: _details.text,
            subjectUserId: widget.subjectUserId,
            rideId: widget.rideId,
          ));
      if (mounted) Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (mounted) {
        setState(() => _serverError = e.messageFor('details') ?? e.message);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return AlertDialog(
      title: Text(widget.subjectName == null
          ? 'Report this ride'
          : 'Report ${widget.subjectName}'),
      scrollable: true,
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
              'Reports go to your company’s admins, not to the person. If you are in danger, call 112 first.',
              style: text.bodySmall),
          const SizedBox(height: Space.lg),
          DropdownButtonFormField<ReportCategory>(
            key: const Key('report-category'),
            initialValue: _category,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'What happened?'),
            items: [
              for (final c in ReportCategory.values)
                DropdownMenuItem(
                    value: c,
                    child: Text(c.label, overflow: TextOverflow.ellipsis))
            ],
            onChanged: _busy
                ? null
                : (v) => setState(() => _category = v ?? _category),
          ),
          const SizedBox(height: Space.md),
          TextField(
            key: const Key('report-details'),
            controller: _details,
            maxLength: ReportDraft.maxDetails,
            maxLines: 4,
            enabled: !_busy,
            onChanged: (_) => setState(() => _serverError = null),
            decoration:
                InputDecoration(labelText: 'Details', errorText: _error),
          ),
        ],
      ),
      actions: [
        TextButton(
            onPressed: _busy ? null : () => Navigator.pop(context, false),
            child: const Text('Cancel')),
        TextButton(
            key: const Key('send-report'),
            onPressed: _busy ? null : _send,
            child: Text(_busy ? 'Sending…' : 'Send report')),
      ],
    );
  }
}
