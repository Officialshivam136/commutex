import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/api_exception.dart';
import '../domain/company.dart';
import '../domain/company_repository.dart';

class CompanyRepositoryImpl implements CompanyRepository {
  CompanyRepositoryImpl(this._api);

  final ApiClient _api;

  @override
  Future<CompanyInfo> mine() async {
    try {
      final res = await _api.dio.get<Map<String, dynamic>>('/company');
      return CompanyInfo.fromJson(res.data!);
    } on DioException catch (e) {
      throw ApiException.from(e);
    }
  }
}
