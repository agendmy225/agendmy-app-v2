// Assinatura do estabelecimento: mesma regra do app (services/subscription.ts).
import { Link } from 'react-router-dom';
import { MI } from '../components/ui';
import { useAuth } from '../auth';
import { useStaffContext } from './staff';
import { plural } from './format';

// o preco fica so no servidor (functions-pagamentos)
export const PLAN = { trialDays: 30, graceDays: 5 };
export type SubStatus = 'trial' | 'active' | 'past_due' | 'suspended' | 'cancelled';
export interface SubView {
  status: SubStatus; label: string; color: string; icon: string; description: string;
  daysLeft: number | null; overdueDays: number | null; trialEndsAt: Date | null; exempt: boolean; paidCount: number;
}
const DAY = 864e5;
const toDate = (v: unknown): Date | null => {
  if (v instanceof Date) return v;
  const t = v as { toDate?: () => Date } | undefined;
  return t && typeof t.toDate === 'function' ? t.toDate() : null;
};
export const fmtMoney = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;
export const fmtDate = (d: Date | null) => (d ? d.toLocaleDateString('pt-BR') : '-');

export const subscriptionView = (business: Record<string, unknown> | null | undefined): SubView => {
  const sub = ((business && business.subscription) || {}) as Record<string, unknown>;
  const now = Date.now();
  const trialEndsAt = toDate(sub.trialEndsAt);
  const overdueSince = toDate(sub.overdueSince);
  const paidCount = Number(sub.paidCount) || 0;
  const exempt = sub.exempt === true;
  const status: SubStatus = ['trial', 'active', 'past_due', 'suspended', 'cancelled'].includes(String(sub.status)) ? (sub.status as SubStatus) : 'trial';
  const base = { status, trialEndsAt, exempt, paidCount, daysLeft: null, overdueDays: null };
  if (exempt) return { ...base, label: 'Isento', color: 'var(--success)', icon: 'verified', description: 'Este negócio não paga mensalidade.' };
  if (status === 'active') return { ...base, label: 'Em dia', color: 'var(--success)', icon: 'check-circle', description: 'Sua assinatura está ativa.' };
  if (status === 'past_due') {
    const overdueDays = overdueSince ? Math.max(0, Math.floor((now - overdueSince.getTime()) / DAY)) : 0;
    const left = Math.max(0, PLAN.graceDays - overdueDays);
    return {
      ...base, overdueDays, label: 'Pagamento pendente', color: 'var(--warning)', icon: 'warning',
      description: left > 0 ? `Ative sua assinatura em até ${plural(left, 'dia')} para seu negócio continuar aparecendo no app.` : 'Ative sua assinatura para seu negócio continuar aparecendo no app.',
    };
  }
  if (status === 'suspended') return { ...base, label: 'Suspenso', color: 'var(--error)', icon: 'block', description: 'Seu negócio não está aparecendo para os clientes. Ative a assinatura para voltar.' };
  if (status === 'cancelled') return { ...base, label: 'Cancelada', color: 'var(--light-text)', icon: 'cancel', description: 'Sua assinatura foi cancelada.' };
  const daysLeft = trialEndsAt ? Math.max(0, Math.ceil((trialEndsAt.getTime() - now) / DAY)) : PLAN.trialDays;
  return {
    ...base, daysLeft, label: 'Teste grátis', color: 'var(--primary)', icon: 'card-giftcard',
    description: trialEndsAt && trialEndsAt.getTime() <= now ? 'Seu teste grátis terminou.' : trialEndsAt ? `Seu teste grátis termina em ${plural(daysLeft, 'dia')}, no dia ${fmtDate(trialEndsAt)}.` : `Você tem ${PLAN.trialDays} dias de teste grátis.`,
  };
};

export const needsAttention = (v: SubView) =>
  !v.exempt && (v.status === 'past_due' || v.status === 'suspended' || (v.status === 'trial' && v.daysLeft !== null && v.daysLeft <= 7));

export const SubBannerView = ({ business }: { business: Record<string, unknown> | null }) => {
  if (!business) return null;
  const v = subscriptionView(business);
  if (!needsAttention(v)) return null;
  return (
    <Link to="/negocio/assinatura" className="sub-banner" style={{ borderColor: v.color }}>
      <MI n={v.icon} size={24} color={v.color} />
      <span className="tx"><b style={{ color: v.color }}>{v.label}</b><small>{v.description}</small></span>
      <MI n="chevron-right" color="var(--light-text)" />
    </Link>
  );
};

/** Aviso para a tela inicial do dono. */
export const SubscriptionBanner = () => {
  const { profile } = useAuth();
  const ctx = useStaffContext(profile);
  return <SubBannerView business={ctx.business as unknown as Record<string, unknown> | null} />;
};
