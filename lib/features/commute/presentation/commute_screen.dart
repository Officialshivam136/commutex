import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/presentation/session_controller.dart';
import '../../company/presentation/company_providers.dart';
import '../../profile/domain/app_user.dart';
import '../domain/commute.dart';
import '../domain/commute_format.dart';
import 'commute_providers.dart';

class CommuteScreen extends ConsumerWidget {
  const CommuteScreen({super.key});

  Future<void> _setPaused(BuildContext context, WidgetRef ref,
      CommutePreference p, bool paused) async {
    try {
      await ref.read(commuteRepositoryProvider).setPaused(p.direction, paused);
      ref.invalidate(commutePreferencesProvider);
    } on ApiException catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  String _editRoute(CommuteDirection d) =>
      Uri(path: Routes.commuteEdit, queryParameters: {'direction': d.api})
          .toString();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final prefs = ref.watch(commutePreferencesProvider);
    final company = ref.watch(companyProvider);
    final session = ref.watch(sessionControllerProvider);
    final mode =
        session is SessionSignedIn ? session.user.profile.commuteMode : null;
    final drives = mode == CommuteMode.driver || mode == CommuteMode.both;
    final notReady =
        company.valueOrNull != null && !company.valueOrNull!.readyForCommutes;

    Widget scrollable(List<Widget> children) => RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(companyProvider);
            ref.invalidate(commutePreferencesProvider);
            await ref.read(commutePreferencesProvider.future);
          },
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 480),
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(
                    Space.xl, Space.lg, Space.xl, Space.xxl),
                children: children,
              ),
            ),
          ),
        );

    return Scaffold(
      appBar: AppBar(title: const Text('My commute')),
      body: SafeArea(
        child: prefs.when(
          loading: () => scrollable([
            for (var i = 0; i < 2; i++) ...[
              Skeleton.card(height: 170),
              const SizedBox(height: Space.md)
            ],
          ]),
          error: (e, _) => scrollable([
            ErrorState(
              message: e is ApiException
                  ? e.message
                  : 'Could not load your commute.',
              onRetry: () => ref.invalidate(commutePreferencesProvider),
            ),
          ]),
          data: (list) {
            CommutePreference? find(CommuteDirection d) {
              for (final p in list) {
                if (p.direction == d) return p;
              }
              return null;
            }

            return scrollable([
              if (notReady) ...[
                const InlineBanner(
                  "Your company hasn't set up an office and pickup areas yet, so a commute can't be created. Ask your company admin.",
                  tone: BannerTone.warning,
                ),
                const SizedBox(height: Space.lg),
              ],
              for (final d in CommuteDirection.values) ...[
                _DirectionCard(
                  direction: d,
                  preference: find(d),
                  showDetour: drives,
                  canSetUp: !notReady,
                  onEdit: () => context.push(_editRoute(d)),
                  onPausedChanged: (p, paused) =>
                      _setPaused(context, ref, p, paused),
                ),
                const SizedBox(height: Space.md),
              ],
              Text(
                'Times are in India Standard Time. We use your area, not your address, to find coworkers on a similar route.',
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ]);
          },
        ),
      ),
    );
  }
}

class _DirectionCard extends StatelessWidget {
  const _DirectionCard({
    required this.direction,
    required this.preference,
    required this.showDetour,
    required this.canSetUp,
    required this.onEdit,
    required this.onPausedChanged,
  });

  final CommuteDirection direction;
  final CommutePreference? preference;
  final bool showDetour;
  final bool canSetUp;
  final VoidCallback onEdit;
  final void Function(CommutePreference, bool paused) onPausedChanged;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final c = context.colors;
    final p = preference;
    final icon = direction == CommuteDirection.morning
        ? Icons.wb_sunny_outlined
        : Icons.nights_stay_outlined;

    final header = Row(
      children: [
        Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(
              color: c.accentSoft,
              borderRadius: BorderRadius.circular(Radii.md)),
          child: Icon(icon, color: c.accent, size: 22),
        ),
        const SizedBox(width: Space.md),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('${direction.label} commute', style: text.titleMedium),
              Text(direction.subtitle, style: text.bodySmall),
            ],
          ),
        ),
        if (p != null)
          StatusChip(p.paused ? 'Paused' : 'Active',
              tone: p.paused ? ChipTone.warning : ChipTone.success),
      ],
    );

    if (p == null) {
      return AppCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            header,
            const SizedBox(height: Space.md),
            Text('Not set up yet.', style: text.bodyMedium),
            const SizedBox(height: Space.md),
            AppButton(
              label: 'Set up ${direction.label.toLowerCase()} commute',
              kind: AppButtonKind.secondary,
              onPressed: canSetUp ? onEdit : null,
            ),
          ],
        ),
      );
    }

    final from =
        direction == CommuteDirection.morning ? p.zoneName : p.officeName;
    final to =
        direction == CommuteDirection.morning ? p.officeName : p.zoneName;
    final distance = p.approxDistanceKm == null
        ? ''
        : ' · about ${p.approxDistanceKm!.toStringAsFixed(1)} km';

    Widget line(IconData i, String t) => Padding(
          padding: const EdgeInsets.only(top: Space.sm),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(i, size: 18, color: c.textMuted),
              const SizedBox(width: Space.sm),
              Expanded(child: Text(t, style: text.bodyMedium)),
            ],
          ),
        );

    return AppCard(
      onTap: onEdit,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          header,
          const SizedBox(height: Space.sm),
          line(Icons.place_outlined, '$from to $to$distance'),
          line(Icons.schedule, 'Leave ${formatWindow(p.startMin, p.endMin)}'),
          line(Icons.calendar_today_outlined, weekdaySummary(p.weekdays)),
          if (p.vehiclePreference != VehiclePreference.any)
            line(Icons.directions_car_outlined,
                'Prefer: ${p.vehiclePreference.label}'),
          if (showDetour)
            line(Icons.alt_route,
                'Detour up to ${p.maxDetourMin} min when driving'),
          const Divider(height: Space.xl),
          Row(
            children: [
              Expanded(
                child: Text(
                  p.paused ? "Paused: you won't be matched" : 'Open to matches',
                  style: text.bodyMedium,
                ),
              ),
              Switch(
                key: Key('commute-active-${direction.api}'),
                value: !p.paused,
                onChanged: (active) => onPausedChanged(p, !active),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
