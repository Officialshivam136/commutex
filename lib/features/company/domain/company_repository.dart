import 'company.dart';

abstract class CompanyRepository {
  /// The signed-in user's company: policy, offices and pickup zones. Throws `ApiException`.
  Future<CompanyInfo> mine();
}
