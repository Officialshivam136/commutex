import type { HttpApi } from './httpApi';
import type {
  AdminCompany,
  AdminOverview,
  AdminPerson,
  AdminReport,
  AdminVehicle,
  AuditEntry,
  Page,
  PlatformCompany,
  UserStatus,
} from './types';

const qs = (q: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams(
    Object.entries(q)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, String(v)]),
  );
  const s = p.toString();
  return s ? `?${s}` : '';
};

/** Company admin and platform admin requests. Only works against the server (there is no admin in the demo). */
export class AdminApi {
  private readonly http: HttpApi;

  constructor(http: HttpApi) {
    this.http = http;
  }

  overview = () => this.http.request<AdminOverview>('GET', '/admin/overview');
  people = (q: { status?: UserStatus; search?: string; page?: number }) =>
    this.http.request<Page<AdminPerson>>('GET', `/admin/people${qs(q)}`);
  approve = (id: string) => this.http.request<AdminPerson>('POST', `/admin/people/${id}/approve`, {});
  suspend = (id: string, reason: string) =>
    this.http.request<AdminPerson>('POST', `/admin/people/${id}/suspend`, { reason });
  reinstate = (id: string) => this.http.request<AdminPerson>('POST', `/admin/people/${id}/reinstate`, {});
  setRole = (id: string, role: 'EMPLOYEE' | 'COMPANY_ADMIN') =>
    this.http.request<AdminPerson>('POST', `/admin/people/${id}/role`, { role });

  vehicles = (q: { status?: string; page?: number }) =>
    this.http.request<Page<AdminVehicle>>('GET', `/admin/vehicles${qs(q)}`);
  registration = (id: string) =>
    this.http.request<{ registrationNumber: string }>('GET', `/admin/vehicles/${id}/registration`);
  verifyVehicle = (id: string, checks: { documentsChecked: boolean; insuranceValidUntil: string; note?: string }) =>
    this.http.request('POST', `/admin/vehicles/${id}/verify`, {
      documentsChecked: checks.documentsChecked,
      insuranceValidUntil: checks.insuranceValidUntil,
      note: checks.note || null,
    });
  rejectVehicle = (id: string, note: string) => this.http.request('POST', `/admin/vehicles/${id}/reject`, { note });

  company = () => this.http.request<AdminCompany>('GET', '/admin/company');
  updateCompany = (
    change: Partial<{
      name: string;
      verificationPolicy: 'DOMAIN_EMAIL' | 'ADMIN_APPROVAL';
      allowTwoWheelers: boolean;
      requireVehicleVerification: boolean;
    }>,
  ) => this.http.request<AdminCompany>('PATCH', '/admin/company', change);
  addPlace = (kind: 'offices' | 'zones', place: { name: string; lat: number; lng: number; address?: string | null }) =>
    this.http.request<AdminCompany>('POST', `/admin/${kind}`, place);
  updatePlace = (
    kind: 'offices' | 'zones',
    id: string,
    change: Partial<{ name: string; lat: number; lng: number; address: string | null; isActive: boolean }>,
  ) => this.http.request<AdminCompany>('PATCH', `/admin/${kind}/${id}`, change);

  reports = (q: { status?: string; page?: number }) =>
    this.http.request<Page<AdminReport>>('GET', `/admin/reports${qs(q)}`);
  updateReport = (id: string, status: 'IN_REVIEW' | 'RESOLVED', resolutionNote?: string) =>
    this.http.request('PATCH', `/admin/reports/${id}`, { status, resolutionNote: resolutionNote || null });

  audit = (page = 1) => this.http.request<Page<AuditEntry>>('GET', `/admin/audit${qs({ page })}`);

  companies = () => this.http.request<PlatformCompany[]>('GET', '/platform/companies');
  createCompany = (c: { name: string; domain: string; verificationPolicy: 'DOMAIN_EMAIL' | 'ADMIN_APPROVAL' }) =>
    this.http.request<AdminCompany>('POST', '/platform/companies', c);
  updatePlatformCompany = (
    id: string,
    change: { status?: 'ACTIVE' | 'SUSPENDED'; addDomain?: string; removeDomain?: string },
  ) => this.http.request<AdminCompany>('PATCH', `/platform/companies/${id}`, change);
  grantAdmin = (id: string, email: string) =>
    this.http.request<AdminPerson>('POST', `/platform/companies/${id}/admins`, { email });
}
