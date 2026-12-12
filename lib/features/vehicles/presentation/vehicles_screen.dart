import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/routes.dart';
import '../../../core/design_system/design_system.dart';
import '../../../core/network/api_exception.dart';
import '../../auth/presentation/session_controller.dart';
import '../domain/vehicle.dart';
import '../domain/vehicle_rules.dart';
import 'vehicle_providers.dart';

/// Status pill for a vehicle. "Verified" always names who verified it; it is not a background check.
class VehicleStatusChip extends StatelessWidget {
  const VehicleStatusChip({super.key, required this.vehicle, this.companyName});

  final Vehicle vehicle;
  final String? companyName;

  @override
  Widget build(BuildContext context) {
    switch (vehicle.verificationStatus) {
      case VerificationStatus.verified:
        return StatusChip('Verified by ${companyName ?? 'your company'}',
            tone: ChipTone.success, icon: Icons.verified_outlined);
      case VerificationStatus.rejected:
        return const StatusChip('Rejected',
            tone: ChipTone.danger, icon: Icons.block);
      case VerificationStatus.selfDeclared:
        return const StatusChip('Self-declared', icon: Icons.edit_note);
    }
  }
}

class VehiclesScreen extends ConsumerWidget {
  const VehiclesScreen({super.key});

  Future<void> _remove(BuildContext context, WidgetRef ref, Vehicle v) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('Remove ${v.title}?'),
        content: const Text(
            'You can add it again later. A vehicle that is part of upcoming rides cannot be removed.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(c, false),
              child: const Text('Keep')),
          FilledButton(
              onPressed: () => Navigator.pop(c, true),
              child: const Text('Remove')),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await ref.read(vehicleRepositoryProvider).delete(v.id);
      ref.invalidate(vehiclesProvider);
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(const SnackBar(content: Text('Vehicle removed.')));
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
    final vehicles = ref.watch(vehiclesProvider);
    final session = ref.watch(sessionControllerProvider);
    final companyName =
        session is SessionSignedIn ? session.user.companyName : null;

    Widget scrollable(List<Widget> children) => RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(vehiclesProvider);
            await ref.read(vehiclesProvider.future);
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
      appBar: AppBar(title: const Text('My vehicles')),
      body: SafeArea(
        child: vehicles.when(
          loading: () => scrollable([
            for (var i = 0; i < 3; i++) ...[
              Skeleton.card(height: 120),
              const SizedBox(height: Space.md)
            ],
          ]),
          error: (e, _) => scrollable([
            ErrorState(
              message: e is ApiException
                  ? e.message
                  : 'Could not load your vehicles.',
              onRetry: () => ref.invalidate(vehiclesProvider),
            ),
          ]),
          data: (list) => list.isEmpty
              ? scrollable([
                  EmptyState(
                    icon: Icons.directions_car_outlined,
                    title: 'No vehicles yet',
                    message:
                        'Add the car or bike you commute in if you want to offer rides. You do not need one to find rides.',
                    actionLabel: 'Add a vehicle',
                    onAction: () => context.push(Routes.vehicleNew),
                  ),
                ])
              : scrollable([
                  for (final v in list) ...[
                    _VehicleCard(
                      vehicle: v,
                      companyName: companyName,
                      onEdit: () => context.push(Uri(
                          path: Routes.vehicleEdit,
                          queryParameters: {'id': v.id}).toString()),
                      onRemove: () => _remove(context, ref, v),
                    ),
                    const SizedBox(height: Space.md),
                  ],
                  if (list.length < VehicleRules.maxVehicles)
                    AppButton(
                      label: 'Add another vehicle',
                      icon: Icons.add,
                      kind: AppButtonKind.secondary,
                      onPressed: () => context.push(Routes.vehicleNew),
                    )
                  else
                    Text(
                        'You have reached the limit of ${VehicleRules.maxVehicles} vehicles.',
                        style: Theme.of(context).textTheme.bodySmall),
                ]),
        ),
      ),
    );
  }
}

class _VehicleCard extends StatelessWidget {
  const _VehicleCard(
      {required this.vehicle,
      required this.companyName,
      required this.onEdit,
      required this.onRemove});

  final Vehicle vehicle;
  final String? companyName;
  final VoidCallback onEdit;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final text = Theme.of(context).textTheme;
    final isBike = vehicle.category == VehicleCategory.twoWheeler;
    final seats = isBike
        ? '1 pillion rider'
        : '${vehicle.passengerCapacity} passenger seat${vehicle.passengerCapacity == 1 ? '' : 's'}';

    return AppCard(
      onTap: onEdit,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                    color: c.accentSoft,
                    borderRadius: BorderRadius.circular(Radii.md)),
                child: Icon(isBike ? Icons.two_wheeler : Icons.directions_car,
                    color: c.accent),
              ),
              const SizedBox(width: Space.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(vehicle.title, style: text.titleMedium),
                    const SizedBox(height: 2),
                    Text(
                      [
                        vehicle.registrationNumber,
                        if (vehicle.color != null) vehicle.color!
                      ].join(' · '),
                      style: text.bodySmall,
                    ),
                  ],
                ),
              ),
              PopupMenuButton<String>(
                tooltip: 'Vehicle actions',
                onSelected: (v) => v == 'edit' ? onEdit() : onRemove(),
                itemBuilder: (_) => const [
                  PopupMenuItem(value: 'edit', child: Text('Edit')),
                  PopupMenuItem(value: 'remove', child: Text('Remove')),
                ],
              ),
            ],
          ),
          const SizedBox(height: Space.md),
          Wrap(
            spacing: Space.sm,
            runSpacing: Space.sm,
            children: [
              StatusChip(seats, icon: Icons.event_seat_outlined),
              VehicleStatusChip(vehicle: vehicle, companyName: companyName),
            ],
          ),
          if (vehicle.verificationStatus == VerificationStatus.rejected &&
              vehicle.verificationNote != null) ...[
            const SizedBox(height: Space.md),
            Text('Reason: ${vehicle.verificationNote}', style: text.bodySmall),
          ],
          if (vehicle.verificationStatus == VerificationStatus.verified &&
              vehicle.insuranceValidUntil != null) ...[
            const SizedBox(height: Space.md),
            Text(
                'Insurance recorded by your company: valid until ${vehicle.insuranceValidUntil}',
                key: const Key('insurance-until'),
                style: text.bodySmall),
          ],
          if (!vehicle.eligibleForRides &&
              vehicle.ineligibleReason != null) ...[
            const SizedBox(height: Space.md),
            InlineBanner(
                VehicleRules.ineligibleMessage(vehicle.ineligibleReason!),
                tone: BannerTone.warning),
          ],
        ],
      ),
    );
  }
}
