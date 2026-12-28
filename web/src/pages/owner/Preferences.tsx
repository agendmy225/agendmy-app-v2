import { useState } from 'react';
import { Page, StaffGate } from '../../components/StaffGate';
import { toast } from '../../components/ui';
import { saveBusiness } from '../../lib/owner';
import { friendlyError } from '../../lib/format';
import { normalizeRate, parsePct, pctText, saveDefaultRate } from '../../lib/commission';
import type { Business } from '../../lib/types';

type B = Business & {
  notifications?: { confirmationEnabled?: boolean; reminderEnabled?: boolean; reminderTime?: number };
  policies?: { cancellationTimeLimit?: number; cancellationFee?: number; noShowFee?: number; advanceBookingLimit?: number };
  paymentMethods?: Record<string, boolean>;
  defaultCommissionRate?: number;
};

const PAY: [string, string][] = [['cash', 'Dinheiro'], ['pix', 'Pix'], ['debitCard', 'Cartão de débito'], ['creditCard', 'Cartão de crédito'], ['transfer', 'Transferência']];
const REMIND = [2, 3, 6, 12, 24, 48];

const Form = ({ business }: { business: B }) => {
  const n = business.notifications || {};
  const po = business.policies || {};
  const [reminderEnabled, setRE] = useState(n.reminderEnabled !== false);
  const [reminderTime, setRT] = useState(REMIND.includes(Number(n.reminderTime)) ? Number(n.reminderTime) : 24);
  const [cancelLimit, setCL] = useState(String(po.cancellationTimeLimit ?? 24));
  const [cancelFee, setCF] = useState(pctText(po.cancellationFee ?? 0));
  const [noShowFee, setNF] = useState(pctText(po.noShowFee ?? 0));
  const [pay, setPay] = useState<Record<string, boolean>>(() => ({ ...(business.paymentMethods || { cash: true }) }));
  const rate0 = normalizeRate(business.defaultCommissionRate);
  const [commission, setCommission] = useState(rate0 ? pctText(rate0) : '');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const num = (v: string, max: number) => Math.min(max, Math.max(0, Number(v.replace(',', '.')) || 0));
    const typed = parsePct(commission);
    if (typed === undefined) return toast('A taxa de comissão precisa ser entre 0% e 100%.');
    const rate = typed ?? 0;
    setBusy(true);
    try {
      if (rate !== rate0) await saveDefaultRate(business.id, rate0, rate);
      await saveBusiness(business.id, {
        notifications: { ...n, reminderEnabled, reminderTime },
        policies: { ...po, cancellationTimeLimit: num(cancelLimit, 168), cancellationFee: num(cancelFee, 100) / 100, noShowFee: num(noShowFee, 100) / 100 },
        paymentMethods: { ...(business.paymentMethods || {}), ...pay },
        defaultCommissionRate: rate,
      });
      toast('Preferências salvas');
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="form-page">
      <h2 className="form-title">Lembrete ao cliente</h2>
      <div className="card" style={{ margin: 0 }}>
        <div className="toggle-row">
          <span>Mandar lembrete antes do horário</span>
          <button className="switch" role="switch" aria-checked={reminderEnabled} aria-label="Lembrete" onClick={() => setRE(!reminderEnabled)} />
        </div>
        {reminderEnabled ? (
          <>
            <p style={{ fontSize: 14, color: 'var(--cafe-2)', margin: '8px 0' }}>Quanto tempo antes (além do aviso de 1 hora antes):</p>
            <div className="opts">
              {REMIND.map((h) => <button key={h} className="chip" aria-pressed={reminderTime === h} onClick={() => setRT(h)}>{h < 24 ? `${h} h` : h === 24 ? '1 dia' : '2 dias'}</button>)}
            </div>
          </>
        ) : null}
      </div>

      <h2 className="form-title">Cancelamento e faltas</h2>
      <div className="row2">
        <label className="field"><span>Cancelar até (horas antes)</span><input inputMode="numeric" value={cancelLimit} onChange={(e) => setCL(e.target.value)} /></label>
        <label className="field"><span>Taxa de cancelamento (%)</span><input inputMode="numeric" value={cancelFee} onChange={(e) => setCF(e.target.value)} /></label>
      </div>
      <label className="field"><span>Taxa por falta (%)</span><input inputMode="numeric" value={noShowFee} onChange={(e) => setNF(e.target.value)} /></label>

      <p className="hint" style={{ marginTop: -6 }}>O cliente vê estas regras antes de confirmar e ao cancelar. O AgendMy não cobra a taxa: ela aparece na sua agenda para você combinar com o cliente.</p>

      <h2 className="form-title">Comissão</h2>
      <label className="field"><span>Taxa de comissão padrão (%)</span><input inputMode="decimal" value={commission} onChange={(e) => setCommission(e.target.value)} placeholder="Não definida" /></label>
      <p className="hint" style={{ marginTop: -6 }}>Vale para quem não tem uma porcentagem própria no cadastro (Gerenciar Profissionais). Ao trocar, a nova taxa conta de hoje em diante, e o que já foi atendido não muda.</p>

      <h2 className="form-title">Formas de pagamento no local</h2>
      <div className="card" style={{ margin: 0 }}>
        {PAY.map(([k, label]) => (
          <div className="toggle-row" key={k}>
            <span>{label}</span>
            <button className="switch" role="switch" aria-checked={!!pay[k]} aria-label={label} onClick={() => setPay({ ...pay, [k]: !pay[k] })} />
          </div>
        ))}
      </div>
      <div className="save-bar"><button className="btn block" disabled={busy} onClick={save}>{busy ? 'Salvando…' : 'Salvar'}</button></div>
    </div>
  );
};

export const Preferences = () => (
  <StaffGate role="owner">
    {({ business }) => <Page title="Lembretes e políticas" sub={business.name} back="/negocio/config"><Form key={business.id} business={business as B} /></Page>}
  </StaffGate>
);
