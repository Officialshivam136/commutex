import { createContext, useContext, type ReactNode } from 'react';
import type { AdminApi } from './adminApi';
import type { CommuteXApi, DemoControls } from './api';

interface ApiValue {
  api: CommuteXApi;
  /** Present only while the site runs on the in-browser demo data. */
  demo: DemoControls | null;
  /** Admin requests; absent when running on the in-browser demo. */
  admin?: AdminApi | null;
}

const ApiContext = createContext<ApiValue | null>(null);

export function ApiProvider({ api, demo, admin = null, children }: ApiValue & { children: ReactNode }) {
  return <ApiContext.Provider value={{ api, demo, admin }}>{children}</ApiContext.Provider>;
}

export function useApi(): CommuteXApi {
  const v = useContext(ApiContext);
  if (!v) throw new Error('useApi outside ApiProvider');
  return v.api;
}

export function useDemo(): DemoControls | null {
  const v = useContext(ApiContext);
  if (!v) throw new Error('useDemo outside ApiProvider');
  return v.demo;
}

export function useAdminApi(): AdminApi | null {
  const v = useContext(ApiContext);
  if (!v) throw new Error('useAdminApi outside ApiProvider');
  return v.admin ?? null;
}
