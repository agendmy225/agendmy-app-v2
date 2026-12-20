// Minha Assinatura: igual ao OwnerSubscriptionScreen do app.
import { useNavigate } from 'react-router-dom';
import { StaffGate } from '../../components/StaffGate';
import { MI, toast } from '../../components/ui';
import { PLAN, fmtDate, fmtMoney, subscriptionView } from '../../lib/subscription';

export const Subscription = () => {
  const nav = useNavigate();
  return (
    <StaffGate role="owner">
      {({ business }) => {
        const v = subscriptionView(business as unknown as Record<string, unknown>);
        const steps = [
          { icon: 'card-giftcard', title: `${PLAN.trialDays} dias grátis`, text: 'Use todas as funções sem pagar nada.' },
          { icon: 'local-offer', title: `${fmtMoney(PLAN.introPrice)} por mês`, text: `Preço promocional nos ${PLAN.introMonths} primeiros meses.` },
          { icon: 'autorenew', title: `${fmtMoney(PLAN.fullPrice)} por mês`, text: `A partir do ${PLAN.introMonths + 1}º mês. Você será avisado antes da mudança.` },
        ];
        return (
          <>
            <header className="ann-header">
              <button className="ann-back" aria-label="Voltar" onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav('/negocio'))}><MI n="arrow-back" size={26} /></button>
              <MI n="card-membership" size={30} />
              <h1 style={{ fontSize: 20 }}>Minha Assinatura</h1>
              <p>Plano AgendMy para estabelecimentos</p>
            </header>
            <div style={{ padding: '16px 16px 32px' }}>
              <div className="sub-status" style={{ borderColor: v.color }}>
                <div className="sub-top"><MI n={v.icon} size={28} color={v.color} /><b style={{ color: v.color }}>{v.label}</b></div>
                <p>{v.description}</p>
                {v.status === 'trial' && v.trialEndsAt ? <small>Teste até {fmtDate(v.trialEndsAt)}</small> : null}
                {v.paidCount > 0 ? <small>{v.paidCount} mensalidade(s) paga(s)</small> : null}
              </div>
              {!v.exempt && v.status !== 'active' ? (
                <button className="btn" style={{ width: '100%', marginTop: 14, gap: 8 }} onClick={() => toast('O pagamento da assinatura está sendo finalizado. Enquanto isso, seu acesso continua normal.')}>
                  <MI n="credit-card" size={20} /> Assinar agora
                </button>
              ) : null}
              <h3 className="sub-h">Como funciona</h3>
              <div className="sub-box">
                {steps.map((s, i) => (
                  <div className="sub-step" key={s.title}>
                    <div className="ic"><MI n={s.icon} size={20} color="var(--primary)" />{i < steps.length - 1 ? <span className="line" /> : null}</div>
                    <div className="tx"><b>{s.title}</b><span>{s.text}</span></div>
                  </div>
                ))}
              </div>
              <h3 className="sub-h">Formas de pagamento</h3>
              <div className="sub-box">
                <div className="sub-pay"><MI n="credit-card" size={20} color="var(--success)" /><span><b>Cartão de crédito:</b> cobrado automaticamente todo mês.</span></div>
                <div className="sub-pay"><MI n="account-balance" size={20} color="var(--primary)" /><span><b>PIX:</b> a cobrança chega todo mês e você paga pelo app do banco.</span></div>
              </div>
              <p className="sub-note">Se o pagamento atrasar, você tem {PLAN.graceDays} dias de tolerância. Depois disso, seu negócio deixa de aparecer para os clientes até a assinatura ser regularizada.</p>
            </div>
          </>
        );
      }}
    </StaffGate>
  );
};
