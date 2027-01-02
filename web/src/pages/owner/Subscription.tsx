// Minha Assinatura: situacao da mensalidade e pagamento por cartao ou Pix (Mercado Pago).
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { StaffGate } from '../../components/StaffGate';
import { MI, Sheet, Spinner, toast } from '../../components/ui';
import { useAuth } from '../../auth';
import { billingError, cancelCard, createPix, getBilling, startCard, type Billing } from '../../lib/billing';
import { PLAN, fmtDate, fmtMoney, subscriptionView } from '../../lib/subscription';
import { plural } from '../../lib/format';
import type { Business } from '../../lib/types';

const day = (ms: number) => fmtDate(new Date(ms));
const STATUS: Record<string, string> = { approved: 'Pago', refunded: 'Devolvido', charged_back: 'Contestado' };

const PayCard = ({ businessId, email: initial, billing }: { businessId: string; email: string; billing: Billing }) => {
  const [email, setEmail] = useState(initial);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      window.location.assign((await startCard(businessId, email)).url);
    } catch (e) {
      toast(billingError(e));
      setBusy(false);
    }
  };
  return (
    <>
      <h3>Pagar com cartão</h3>
      <p className="hint">São {fmtMoney(billing.price)} por mês, cobrados sozinhos no cartão. Você coloca os dados do cartão na página do Mercado Pago; o AgendMy não vê esses dados.</p>
      <label className="field"><span>E-mail da sua conta no Mercado Pago</span><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <p className="hint">Use o mesmo e-mail com que você entra no Mercado Pago. Se for diferente, o pagamento é recusado.</p>
      <button className="btn block" disabled={busy || !email.trim()} onClick={go}>{busy ? 'Abrindo…' : 'Continuar no Mercado Pago'}</button>
    </>
  );
};

const PayPix = ({ businessId, billing, onChange }: { businessId: string; billing: Billing; onChange: (b: Billing) => void }) => {
  const [doc, setDoc] = useState('');
  const [busy, setBusy] = useState(false);
  const { pix } = billing;
  const create = async () => {
    setBusy(true);
    try {
      onChange(await createPix(businessId, doc));
    } catch (e) {
      toast(billingError(e));
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pix!.code);
      toast('Código copiado');
    } catch {
      toast('Toque e segure no código para copiar.');
    }
  };
  // confere sozinho enquanto o codigo esta na tela
  useEffect(() => {
    if (!pix) return;
    const t = setInterval(() => { getBilling(businessId).then(onChange).catch(() => undefined); }, 10000);
    return () => clearInterval(t);
  }, [businessId, pix, onChange]);
  if (!pix) {
    return (
      <>
        <h3>Pagar com Pix</h3>
        <p className="hint">Geramos um código de {fmtMoney(billing.price)} para pagar no app do seu banco. Vale por um mês, e todo mês avisamos quando o próximo estiver disponível.</p>
        <label className="field"><span>CPF ou CNPJ de quem paga</span><input inputMode="numeric" value={doc} onChange={(e) => setDoc(e.target.value)} /></label>
        <button className="btn block" disabled={busy || !doc.trim()} onClick={create}>{busy ? 'Gerando…' : 'Gerar Pix'}</button>
      </>
    );
  }
  return (
    <div style={{ textAlign: 'center' }}>
      <h3>Pix de {fmtMoney(pix.amount)}</h3>
      {pix.image ? <img src={`data:image/png;base64,${pix.image}`} alt="QR Code do Pix" style={{ width: 220, height: 220, margin: '12px auto' }} /> : null}
      <p style={{ fontSize: 12, wordBreak: 'break-all', userSelect: 'all', color: 'var(--light-text)', marginBottom: 12 }}>{pix.code}</p>
      <button className="btn block" onClick={copy}><MI n="content-copy" size={18} /> Copiar código</button>
      <p className="hint" style={{ marginTop: 10 }}>Vale até {day(pix.expiresAt)}. Esta tela avisa sozinha quando o pagamento cair.</p>
    </div>
  );
};

const Content = ({ business, email }: { business: Business; email: string }) => {
  const v = subscriptionView(business as unknown as Record<string, unknown>);
  const [billing, setBilling] = useState<Billing | null>(null);
  const [failed, setFailed] = useState(false);
  const [pay, setPay] = useState<'choose' | 'card' | 'pix' | null>(null);
  const [busy, setBusy] = useState(false);
  const close = useCallback(() => setPay(null), []);

  const load = useCallback(() => {
    setFailed(false);
    getBilling(business.id).then(setBilling).catch(() => setFailed(true));
  }, [business.id]);
  // recarrega quando um pagamento entra ou a situacao muda
  useEffect(load, [load, v.status, v.paidCount]);
  const [seen, setSeen] = useState(v.paidCount);
  useEffect(() => {
    if (v.paidCount > seen) {
      setPay(null);
      toast('Pagamento recebido. Obrigado!');
    }
    setSeen(v.paidCount);
  }, [v.paidCount, seen]);

  const cancel = async () => {
    if (!window.confirm('Cancelar a cobrança no cartão? Você continua aparecendo até o fim do período já pago.')) return;
    setBusy(true);
    try {
      setBilling(await cancelCard(business.id));
      toast('Cobrança no cartão cancelada');
    } catch (e) {
      toast(billingError(e));
    } finally {
      setBusy(false);
    }
  };
  const start = () => {
    if (!billing?.open) return toast('O pagamento da assinatura está sendo finalizado. Enquanto isso, seu acesso continua normal.');
    setPay('choose');
  };

  const plan = billing?.plan;
  const twoPrices = !!plan && plan.introMonths > 0 && plan.introPrice !== plan.fullPrice;
  const steps = [
    { icon: 'card-giftcard', title: `${PLAN.trialDays} dias grátis`, text: 'Use todas as funções sem pagar nada.' },
    ...(plan && twoPrices ? [{ icon: 'local-offer', title: `${fmtMoney(plan.introPrice)} por mês`, text: `Preço promocional nos ${plan.introMonths} primeiros meses.` }] : []),
    ...(plan ? [{ icon: 'autorenew', title: `${fmtMoney(plan.fullPrice)} por mês`, text: twoPrices ? `A partir do ${plan.introMonths + 1}º mês. Você será avisado antes da mudança.` : 'Depois do período grátis.' }] : []),
  ];
  const paidUntil = (business as unknown as { subscription?: { paidUntil?: { toDate?: () => Date } } }).subscription?.paidUntil?.toDate?.();

  return (
    <div style={{ padding: '16px 16px 32px' }}>
      <div className="sub-status" style={{ borderColor: v.color }}>
        <div className="sub-top"><MI n={v.icon} size={28} color={v.color} /><b style={{ color: v.color }}>{v.label}</b></div>
        <p>{v.description}</p>
        {v.status === 'trial' && v.trialEndsAt ? <small>Teste até {fmtDate(v.trialEndsAt)}</small> : null}
        {v.status === 'active' && !v.exempt && billing?.card && billing.nextPaymentAt ? <small>Próxima cobrança no cartão: {day(billing.nextPaymentAt)}, {fmtMoney(billing.price)}</small> : null}
        {v.status === 'active' && !v.exempt && !billing?.card && paidUntil ? <small>Pago até {fmtDate(paidUntil)}</small> : null}
        {v.paidCount > 0 ? <small>{plural(v.paidCount, 'mensalidade paga', 'mensalidades pagas')}</small> : null}
      </div>

      {failed ? <button className="btn ghost block" style={{ marginTop: 14 }} onClick={load}>Não foi possível carregar o pagamento. Tentar de novo</button> : null}
      {!v.exempt && !billing && !failed ? <Spinner /> : null}
      {!v.exempt && billing && !billing.card ? (
        <button className="btn block" style={{ marginTop: 14, gap: 8 }} onClick={start}>
          <MI n="credit-card" size={20} /> {v.status === 'active' ? 'Pagar ou cadastrar cartão' : 'Assinar agora'}
        </button>
      ) : null}
      {billing?.card ? (
        <button className="btn ghost block" style={{ marginTop: 14 }} disabled={busy} onClick={cancel}>{busy ? 'Cancelando…' : 'Cancelar cobrança no cartão'}</button>
      ) : null}

      {billing?.payments.length ? (
        <>
          <h3 className="sub-h">Pagamentos</h3>
          <div className="sub-box">
            {billing.payments.map((p) => (
              <div className="sub-pay" key={p.id}><MI n={p.method === 'card' ? 'credit-card' : 'qr-code'} size={20} color="var(--primary)" /><span><b>{fmtMoney(p.amount)}</b> em {day(p.paidAt)} · {p.method === 'card' ? 'Cartão' : 'Pix'} · {STATUS[p.status] || p.status}</span></div>
            ))}
          </div>
        </>
      ) : null}

      <h3 className="sub-h">Como funciona</h3>
      <div className="sub-box">
        {steps.map((s, i) => (
          <div className="sub-step" key={s.icon}>
            <div className="ic"><MI n={s.icon} size={20} color="var(--primary)" />{i < steps.length - 1 ? <span className="line" /> : null}</div>
            <div className="tx"><b>{s.title}</b><span>{s.text}</span></div>
          </div>
        ))}
      </div>
      <h3 className="sub-h">Formas de pagamento</h3>
      <div className="sub-box">
        <div className="sub-pay"><MI n="credit-card" size={20} color="var(--success)" /><span><b>Cartão de crédito:</b> cobrado automaticamente todo mês.</span></div>
        <div className="sub-pay"><MI n="account-balance" size={20} color="var(--primary)" /><span><b>Pix:</b> a cobrança chega todo mês e você paga pelo app do banco.</span></div>
      </div>
      <p className="sub-note">Se o pagamento atrasar, você tem {PLAN.graceDays} dias de tolerância. Depois disso, seu negócio deixa de aparecer para os clientes até a assinatura ser regularizada.</p>
      <p className="sub-note">Você pode cancelar quando quiser e desistir em até 7 dias depois da primeira mensalidade, com o valor de volta. <Link className="link-btn" to="/termos">Ver os Termos de Uso</Link></p>

      {pay && billing ? (
        <Sheet onClose={close} label="Pagar mensalidade">
          {pay === 'choose' ? (
            <>
              <h3 style={{ marginBottom: 12 }}>Como você quer pagar?</h3>
              <button className="btn block" style={{ gap: 8, marginBottom: 10 }} onClick={() => setPay('card')}><MI n="credit-card" size={20} /> Cartão, automático todo mês</button>
              <button className="btn ghost block" style={{ gap: 8 }} onClick={() => setPay('pix')}><MI n="qr-code" size={20} /> Pix, um código por mês</button>
            </>
          ) : pay === 'card' ? <PayCard businessId={business.id} email={email} billing={billing} />
            : <PayPix businessId={business.id} billing={billing} onChange={setBilling} />}
        </Sheet>
      ) : null}
    </div>
  );
};

export const Subscription = () => {
  const nav = useNavigate();
  const { profile } = useAuth();
  return (
    <StaffGate role="owner">
      {({ business }) => (
        <>
          <header className="ann-header">
            <button className="ann-back" aria-label="Voltar" onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav('/negocio'))}><MI n="arrow-back" size={26} /></button>
            <MI n="card-membership" size={30} />
            <h1 style={{ fontSize: 20 }}>Minha Assinatura</h1>
            <p>Plano AgendMy para estabelecimentos</p>
          </header>
          <Content key={business.id} business={business} email={profile?.email || ''} />
        </>
      )}
    </StaffGate>
  );
};
