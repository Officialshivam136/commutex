import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../api/ApiContext';
import { Icon } from './Icon';

const EVENT = 'commutex:inbox-changed';

/** Tell the bell to check again (after notifications were marked read). */
export const inboxChanged = () => window.dispatchEvent(new Event(EVENT));

/** Unread count for the bell, checked every 30 seconds while the page is open and whenever the window regains focus. */
export function useUnreadCount(): number {
  const api = useApi();
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    const check = () => {
      api
        .inbox()
        .then((i) => {
          if (live) setN(i.unread);
        })
        .catch(() => {});
    };
    check();
    const t = setInterval(check, 30_000);
    window.addEventListener('focus', check);
    window.addEventListener(EVENT, check);
    return () => {
      live = false;
      clearInterval(t);
      window.removeEventListener('focus', check);
      window.removeEventListener(EVENT, check);
    };
  }, [api]);
  return n;
}

export function NotificationBell({ count: n }: { count: number }) {
  return (
    <Link
      to="/app/notifications"
      className="icon-btn bell"
      aria-label={n ? `Notifications, ${n} unread` : 'Notifications'}
    >
      <Icon name="bell" size={19} />
      {n ? (
        <span key={n} className="bell-count" aria-hidden="true">
          {n > 9 ? '9+' : n}
        </span>
      ) : null}
    </Link>
  );
}
