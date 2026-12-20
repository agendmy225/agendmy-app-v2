// Comunicados do AgendMy (mesma colecao "announcements" do app) + sininho.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../auth';
import { MI } from '../components/ui';

export interface Ann { id: string; title: string; body: string; createdAt: Date | null }
const NEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const keyFor = (uid: string) => `announcements_last_seen_${uid}`;
const listeners = new Set<(t: number) => void>();

export const useAnnouncements = () => {
  const { user, profile } = useAuth();
  const uid = user?.uid;
  const userType = profile?.userType;
  const [list, setList] = useState<Ann[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [lastSeen, setLastSeen] = useState<number | null>(null);

  useEffect(() => {
    if (!uid) return undefined;
    return onSnapshot(query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(30)), (snap) => {
      const items: Ann[] = [];
      snap.docs.forEach((d) => {
        const x = d.data() || {};
        if (x.status !== 'sent') return;
        const aud = x.audience || 'all';
        if (aud !== 'all' && aud !== userType) return;
        items.push({ id: d.id, title: x.title || '', body: x.body || '', createdAt: typeof x.createdAt?.toDate === 'function' ? x.createdAt.toDate() : null });
      });
      setList(items);
      setLoaded(true);
    }, () => setLoaded(true));
  }, [uid, userType]);

  useEffect(() => {
    if (!uid) return undefined;
    try {
      const v = localStorage.getItem(keyFor(uid));
      setLastSeen(v ? Number(v) : null);
    } catch {
      /* sem storage */
    }
    const l = (t: number) => setLastSeen(t);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, [uid]);

  const markAllSeen = useCallback(() => {
    if (!uid) return;
    const now = Date.now();
    try {
      localStorage.setItem(keyFor(uid), String(now));
    } catch {
      /* ok */
    }
    listeners.forEach((l) => l(now));
  }, [uid]);

  const threshold = lastSeen ?? Date.now() - NEW_WINDOW_MS;
  const isUnread = useCallback((a: Ann) => !!a.createdAt && a.createdAt.getTime() > threshold, [threshold]);
  return { list, loaded, isUnread, markAllSeen, unreadCount: list.filter(isUnread).length };
};

export const Bell = () => {
  const { unreadCount } = useAnnouncements();
  return (
    <Link to="/comunicados" className="bell" aria-label="Comunicados">
      <MI n={unreadCount ? 'notifications-active' : 'notifications'} size={26} color={unreadCount ? '#FFC107' : 'var(--brand-red)'} />
      {unreadCount ? <span className="bell-badge">{unreadCount > 9 ? '9+' : unreadCount}</span> : null}
    </Link>
  );
};
