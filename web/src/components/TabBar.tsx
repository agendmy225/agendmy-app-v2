// Barra de baixo igual ao app: muda conforme o tipo de conta.
import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { lastUserType, useAuth } from '../auth';
import { MI } from './ui';

const useCount = (field: string | null, value: string | undefined, extra: [string, unknown]) => {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!field || !value) {
      setN(0);
      return;
    }
    return onSnapshot(query(collection(db, 'appointments'), where(field, '==', value), where(extra[0], '==', extra[1])),
      (s) => setN(s.size), () => setN(0));
  }, [field, value, extra[0], extra[1]]);
  return n;
};

const Badge = ({ n }: { n: number }) => (n ? <span className="badge-dot">{n > 9 ? '9+' : n}</span> : null);

export const TabBar = () => {
  const { user, profile, ready } = useAuth();
  const t = profile?.userType || (!ready ? lastUserType() : undefined);
  const clientUnread = useCount(user && t !== 'owner' && t !== 'professional' ? 'clientId' : null, user?.uid, ['clientUnread', true]);
  const ownerPending = useCount(t === 'owner' ? 'businessId' : null, profile?.businessId, ['status', 'scheduled']);
  const proPending = useCount(t === 'professional' ? 'professionalId' : null, profile?.professionalId, ['status', 'scheduled']);
  const cls = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '');

  return (
    <nav className="tabbar" aria-label="Navegação principal">
      {t === 'owner' ? (
        <>
          <NavLink to="/" end className={cls}><MI n="home" />Início</NavLink>
          <NavLink to="/painel" className={cls}><MI n="event" />Agendamentos<Badge n={ownerPending} /></NavLink>
          <NavLink to="/negocio" className={cls}><MI n="business" />Meu Negócio</NavLink>
          <NavLink to={profile?.businessId ? `/e/${profile.businessId}` : '/negocio'} className={cls}><MI n="storefront" />Minha Página</NavLink>
        </>
      ) : t === 'professional' ? (
        <>
          <NavLink to="/painel" className={cls}><MI n="event-note" />Minha Agenda<Badge n={proPending} /></NavLink>
          <NavLink to="/meus-horarios" className={cls}><MI n="schedule" />Meus Horários</NavLink>
          <NavLink to="/meu-perfil" className={cls}><MI n="person" />Perfil</NavLink>
        </>
      ) : (
        <>
          <NavLink to="/" end className={cls}><MI n="home" />Início</NavLink>
          <NavLink to="/agendamentos" className={cls}><MI n="schedule" />Agendamentos<Badge n={clientUnread} /></NavLink>
          <NavLink to="/conta" className={cls}><MI n="person" />Perfil</NavLink>
        </>
      )}
    </nav>
  );
};
