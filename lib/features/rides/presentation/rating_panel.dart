import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../domain/ride.dart';
import 'ride_providers.dart';
import 'ride_widgets.dart';

/// After a ride has left (for a week), the people who shared it can rate each other once.
/// Shows nothing when there is nobody to rate or the ratings are closed.
class RatePanel extends StatelessWidget {
  const RatePanel(
      {super.key, required this.ride, required this.onRated, DateTime? now})
      : _now = now;

  final Ride ride;

  /// Called after a rating is saved, so the ride can be reloaded (it then lists who has been rated).
  final VoidCallback onRated;
  final DateTime? _now;

  @override
  Widget build(BuildContext context) {
    if (!ride.ratingsOpen(_now ?? DateTime.now()) ||
        ride.ratablePeople.isEmpty) {
      return const SizedBox.shrink();
    }
    final text = Theme.of(context).textTheme;
    final todo = ride.unratedPeople;
    return AppCard(
      key: const Key('rate-panel'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('How was the ride?', style: text.titleMedium),
          const SizedBox(height: Space.xs),
          if (todo.isEmpty)
            Text('Thanks, you have rated everyone on this ride.',
                style: text.bodySmall)
          else ...[
            Text(
              'Ratings are private. People see a driver’s average only once they have at least 3.',
              style: text.bodySmall,
            ),
            for (final p in todo)
              _RateOne(
                  key: ValueKey('rate-${p.id}'),
                  ride: ride,
                  person: p,
                  onRated: onRated),
          ],
        ],
      ),
    );
  }
}

class _RateOne extends ConsumerStatefulWidget {
  const _RateOne(
      {super.key,
      required this.ride,
      required this.person,
      required this.onRated});

  final Ride ride;
  final Person person;
  final VoidCallback onRated;

  @override
  ConsumerState<_RateOne> createState() => _RateOneState();
}

class _RateOneState extends ConsumerState<_RateOne> {
  int _score = 0;
  final _comment = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(rideRepositoryProvider).rate(widget.ride.id,
          rateeId: widget.person.id, score: _score, comment: _comment.text);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content:
              Text('Thanks. Your rating for ${widget.person.name} is saved.')));
      widget.onRated();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.messageFor('score') ?? e.message);
      // Already rated (say, on another device): reload so this person drops off the list.
      if (e.statusCode == 409) widget.onRated();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final c = context.colors;
    final p = widget.person;
    return Padding(
      padding: const EdgeInsets.only(top: Space.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            PersonAvatar(p, size: 28),
            const SizedBox(width: Space.sm),
            Expanded(child: Text(p.name, style: text.titleSmall)),
          ]),
          const SizedBox(height: Space.sm),
          Semantics(
            label: 'Rate ${p.name}',
            container: true,
            child: Row(
              children: [
                for (var n = 1; n <= 5; n++)
                  IconButton(
                    key: Key('star-${p.id}-$n'),
                    tooltip: '$n ${n == 1 ? 'star' : 'stars'}',
                    isSelected: n <= _score,
                    onPressed: _busy ? null : () => setState(() => _score = n),
                    icon: Icon(Icons.star_border, color: c.textMuted),
                    selectedIcon: Icon(Icons.star, color: c.warning),
                  ),
              ],
            ),
          ),
          if (_score > 0) ...[
            TextField(
              key: Key('comment-${p.id}'),
              controller: _comment,
              maxLength: 300,
              maxLines: 2,
              enabled: !_busy,
              decoration: const InputDecoration(
                  labelText:
                      'Anything to add? (optional, only company admins see it)'),
            ),
            if (_error != null) ...[
              InlineBanner(_error!, tone: BannerTone.error),
              const SizedBox(height: Space.sm)
            ],
            AppButton(
                key: Key('save-rating-${p.id}'),
                label: 'Save rating',
                loading: _busy,
                expand: false,
                onPressed: _save),
          ],
        ],
      ),
    );
  }
}
