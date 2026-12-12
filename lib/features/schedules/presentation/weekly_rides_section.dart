import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../commute/domain/commute.dart';
import '../../commute/domain/commute_format.dart';
import '../../rides/domain/ride.dart';
import '../domain/schedule.dart';
import 'schedule_providers.dart';

/// The driver's weekly rides, shown above their upcoming rides. Hidden when there are none.
class WeeklyRidesSection extends ConsumerWidget {
  const WeeklyRidesSection({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final schedules = ref.watch(schedulesProvider);
    return schedules.maybeWhen(
      data: (list) => list.isEmpty
          ? const SizedBox.shrink()
          : Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const SectionHeader('Weekly rides'),
                for (final s in list) ...[
                  _ScheduleCard(schedule: s),
                  const SizedBox(height: Space.md)
                ],
                const SizedBox(height: Space.sm),
              ],
            ),
      orElse: () => const SizedBox.shrink(),
    );
  }
}

class _ScheduleCard extends ConsumerStatefulWidget {
  const _ScheduleCard({required this.schedule});

  final Schedule schedule;

  @override
  ConsumerState<_ScheduleCard> createState() => _ScheduleCardState();
}

class _ScheduleCardState extends ConsumerState<_ScheduleCard> {
  bool _busy = false;

  Future<void> _run(Future<Object?> Function() action, String done) async {
    setState(() => _busy = true);
    try {
      await action();
      refreshSchedules(ref);
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(done)));
      }
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _skip() async {
    final s = widget.schedule;
    final today = inIndia(DateTime.now());
    final options = <DateTime>[
      for (var i = 0; i < 14; i++)
        if (s.weekdays.contains(
                DateTime.utc(today.year, today.month, today.day + i).weekday) &&
            !s.skipDates.contains(
                _iso(DateTime.utc(today.year, today.month, today.day + i))))
          DateTime.utc(today.year, today.month, today.day + i),
    ];
    if (options.isEmpty) return;
    final picked = await showModalBottomSheet<DateTime>(
      context: context,
      builder: (context) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [
            const ListTile(title: Text('Which day are you not going?')),
            for (final d in options)
              ListTile(
                key: Key('skip-${_iso(d)}'),
                title:
                    Text(rideDay(istInstant(d.year, d.month, d.day, 12 * 60))),
                onTap: () => Navigator.pop(context, d),
              ),
          ],
        ),
      ),
    );
    if (picked == null) return;
    await _run(
        () => ref.read(scheduleRepositoryProvider).skip(s.id, _iso(picked)),
        'That day is skipped. Anyone with a seat has been told.');
  }

  Future<void> _stop() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Stop this weekly ride?'),
        content: const Text(
            'Its upcoming rides are cancelled and anyone with a seat is told. You can offer it again any time.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Keep')),
          TextButton(
              key: const Key('confirm-stop-weekly'),
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Stop')),
        ],
      ),
    );
    if (ok != true) return;
    await _run(
        () => ref.read(scheduleRepositoryProvider).remove(widget.schedule.id),
        'Weekly ride stopped.');
  }

  static String _iso(DateTime d) =>
      '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  @override
  Widget build(BuildContext context) {
    final s = widget.schedule;
    final text = Theme.of(context).textTheme;
    return AppCard(
      key: Key('schedule-${s.id}'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Expanded(
                child: Text(
                    '${formatClock(s.timeMinutes)} · ${s.direction == CommuteDirection.morning ? 'to the office' : 'from the office'}',
                    style: text.titleSmall)),
            StatusChip(s.active ? 'Weekly' : 'Paused',
                tone: s.active ? ChipTone.success : ChipTone.warning),
          ]),
          const SizedBox(height: Space.xs),
          Text(
              '${weekdaySummary(s.weekdays)} · ${s.seats} ${s.seats == 1 ? 'seat' : 'seats'} · ${s.areaNames.join(' → ')}',
              style: text.bodySmall),
          if (s.skipDates.isNotEmpty) ...[
            const SizedBox(height: Space.xs),
            Text('Skipping: ${s.skipDates.join(', ')}', style: text.bodySmall),
          ],
          const SizedBox(height: Space.sm),
          Wrap(spacing: Space.sm, children: [
            OutlinedButton(
              key: Key('schedule-toggle-${s.id}'),
              onPressed: _busy
                  ? null
                  : () => _run(
                      () => ref
                          .read(scheduleRepositoryProvider)
                          .setActive(s.id, active: !s.active),
                      s.active
                          ? 'Paused. No new rides will open.'
                          : 'Resumed.'),
              child: Text(s.active ? 'Pause' : 'Resume'),
            ),
            if (s.active)
              TextButton(
                  key: Key('schedule-skip-${s.id}'),
                  onPressed: _busy ? null : _skip,
                  child: const Text('Skip a day')),
            TextButton(
                key: Key('schedule-stop-${s.id}'),
                onPressed: _busy ? null : _stop,
                child: const Text('Stop')),
          ]),
        ],
      ),
    );
  }
}
