import 'vehicle.dart';

/// The signed-in user's own vehicles. Every method throws `ApiException` on failure.
abstract class VehicleRepository {
  Future<List<Vehicle>> list();
  Future<Vehicle> create(VehicleDraft draft);
  Future<Vehicle> update(String id, VehicleUpdate update);
  Future<void> delete(String id);
}
