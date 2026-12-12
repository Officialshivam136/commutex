import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useApi } from '../api/ApiContext';
import type { User } from '../api/types';

type SessionState = { status: 'loading' } | { status: 'signedOut' } | { status: 'signedIn'; user: User };

interface SessionValue {
  state: SessionState;
  user: User | null;
  /** Replace the signed-in user after a change (profile, photo, sign-in). */
  setUser(user: User | null): void;
  refresh(): Promise<void>;
  signOut(): Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const api = useApi();
  const [state, setState] = useState<SessionState>({ status: 'loading' });

  const refresh = useCallback(async () => {
    try {
      const user = await api.currentUser();
      setState(user ? { status: 'signedIn', user } : { status: 'signedOut' });
    } catch {
      setState({ status: 'signedOut' });
    }
  }, [api]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<SessionValue>(
    () => ({
      state,
      user: state.status === 'signedIn' ? state.user : null,
      setUser: (user) => setState(user ? { status: 'signedIn', user } : { status: 'signedOut' }),
      refresh,
      signOut: async () => {
        await api.logout();
        setState({ status: 'signedOut' });
      },
    }),
    [api, refresh, state],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(SessionContext);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}

/** The signed-in user. Only for pages behind the sign-in guard. */
export function useUser(): User {
  const { user } = useSession();
  if (!user) throw new Error('useUser without a signed-in user');
  return user;
}
