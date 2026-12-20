// Protege as telas do estabelecimento/profissional e entrega o contexto carregado.
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, type Profile } from '../auth';
import { useStaffContext, type StaffContext } from '../lib/staff';
import type { Business } from '../lib/types';
import { BackButton, Spinner } from './ui';

export const Page = ({ title, sub, children, back = '/negocio', action }: {
  title: string; sub?: string; children: ReactNode; back?: string; action?: ReactNode;
}) => (
  <>
    <header className="bar-header">
      <BackButton fallback={back} className="bar-back" />
      <h1>{title}</h1>
      {sub ? <p>{sub}</p> : null}
      {action ? <div className="bar-action">{action}</div> : null}
    </header>
    {children}
  </>
);

export const StaffGate = ({ role, children }: {
  role: 'owner' | 'professional' | 'any';
  children: (ctx: StaffContext & { business: Business }, profile: Profile) => ReactNode;
}) => {
  const { profile, ready } = useAuth();
  const loc = useLocation();
  const ctx = useStaffContext(profile);
  if (!ready) return <Spinner />;
  if (!profile) return <Navigate to={`/entrar?volta=${encodeURIComponent(loc.pathname)}`} replace />;
  const t = profile.userType;
  if ((role === 'owner' && t !== 'owner') || (role === 'professional' && t !== 'professional') ||
    (role === 'any' && t !== 'owner' && t !== 'professional')) {
    return <Navigate to="/" replace />;
  }
  if (ctx.loading) return <Spinner />;
  if (ctx.noAccess) {
    return <div className="empty" style={{ paddingTop: 80 }}><h3>Acesso desativado</h3><p>O estabelecimento desligou o seu acesso.</p></div>;
  }
  if (!ctx.business) {
    return <div className="empty" style={{ paddingTop: 80 }}><h3>Estabelecimento não encontrado</h3><p>Esta conta não está ligada a um estabelecimento.</p></div>;
  }
  return <>{children(ctx as StaffContext & { business: Business }, profile)}</>;
};
