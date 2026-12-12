import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../data/company_repository_impl.dart';
import '../domain/company.dart';
import '../domain/company_repository.dart';

final companyRepositoryProvider = Provider<CompanyRepository>(
  (ref) => CompanyRepositoryImpl(ref.watch(apiClientProvider)),
);

/// The signed-in user's company. Dropped when no screen shows it, so nothing carries over to the next user.
final companyProvider = FutureProvider.autoDispose<CompanyInfo>(
  (ref) => ref.watch(companyRepositoryProvider).mine(),
);
