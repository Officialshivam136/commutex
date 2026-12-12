import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../domain/safety.dart';
import 'safety_providers.dart';

String _message(Object e) =>
    e is ApiException ? e.message : 'Could not load this.';

/// Your reports, the people you have blocked, and the way to the emergency page.
class SafetyScreen extends ConsumerWidget {
  const SafetyScreen({super.key});

  Future<void> _unblock(
      BuildContext context, WidgetRef ref, BlockedPerson p) async {
    try {
      await ref.read(safetyRepositoryProvider).unblock(p.userId);
      ref.invalidate(blockedPeopleProvider);
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('${p.name} is unblocked.')));
      }
    } on ApiException catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final blocked = ref.watch(blockedPeopleProvider);
    final reports = ref.watch(myReportsProvider);
    final text = Theme.of(context).textTheme;
    final c = context.colors;

    Future<void> refresh() async {
      ref
        ..invalidate(blockedPeopleProvider)
        ..invalidate(myReportsProvider);
      await Future.wait([
        ref.read(blockedPeopleProvider.future),
        ref.read(myReportsProvider.future)
      ]);
    }

    Widget section(String title, AsyncValue<List<Object>> value, String empty,
            Widget Function(Object) row) =>
        AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: text.titleMedium),
              const SizedBox(height: Space.md),
              value.when(
                loading: () => Skeleton.card(height: 48),
                error: (e, _) =>
                    ErrorState(message: _message(e), onRetry: refresh),
                data: (list) => list.isEmpty
                    ? Text(empty, style: text.bodySmall)
                    : Column(children: [for (final x in list) row(x)]),
              ),
            ],
          ),
        );

    return Scaffold(
      appBar: AppBar(title: const Text('Safety')),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: refresh,
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 480),
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(
                    Space.xl, Space.lg, Space.xl, Space.xxl),
                children: [
                  AppButton(
                    key: const Key('open-emergency'),
                    label: 'Emergency',
                    icon: Icons.phone,
                    kind: AppButtonKind.danger,
                    onPressed: () => context.push(Routes.emergency),
                  ),
                  const SizedBox(height: Space.lg),
                  const InlineBanner(
                    'Blocking someone hides their rides from you and yours from them, and cancels any seat between you. They are not told.',
                  ),
                  const SizedBox(height: Space.lg),
                  section(
                    'Blocked people',
                    blocked,
                    'You have not blocked anyone.',
                    (x) {
                      final p = x as BlockedPerson;
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: Space.xs),
                        child: Row(children: [
                          Expanded(child: Text(p.name, style: text.bodyMedium)),
                          TextButton(
                              key: Key('unblock-${p.userId}'),
                              onPressed: () => _unblock(context, ref, p),
                              child: const Text('Unblock')),
                        ]),
                      );
                    },
                  ),
                  const SizedBox(height: Space.md),
                  section(
                    'My reports',
                    reports,
                    'You have not sent any reports.',
                    (x) {
                      final r = x as MyReport;
                      return Padding(
                        padding: const EdgeInsets.only(top: Space.md),
                        child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(children: [
                                Expanded(
                                    child: Text(r.category.label,
                                        style: text.titleSmall)),
                                StatusChip(r.status.label,
                                    tone: r.status == ReportStatus.resolved
                                        ? ChipTone.success
                                        : ChipTone.warning),
                              ]),
                              const SizedBox(height: Space.xs),
                              Text(r.details,
                                  style: text.bodySmall!
                                      .copyWith(color: c.textMuted)),
                              if (r.resolutionNote != null) ...[
                                const SizedBox(height: Space.xs),
                                Text('Outcome: ${r.resolutionNote}',
                                    style: text.bodySmall),
                              ],
                            ]),
                      );
                    },
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
