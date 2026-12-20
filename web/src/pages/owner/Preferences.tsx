import { useState } from 'react';
import { Page, StaffGate } from '../../components/StaffGate';
import { toast } from '../../components/ui';
import { saveBusiness } from '../../lib/owner';
import { friendlyError } from '../../lib/format';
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
  const [reminderTime, setRT] = useState(Number(n.reminderTime) > 1 ? Number(n.reminderTime) : 24);
  const [cancelLimit, setCL] = useState(String(po.cancellationTimeLimit ?? 24));
  const [cancelFee, setCF] = useState(String(Math.round((po.cancellationFee ?? 0) * 100)));
  const [noShowFee, setNF] = useState(String(Math.round((po.noShowFee ?? 0) * 100)));
  const [pay, setPay] = useState<Record<string, boolean>>(() => ({ ...(business.paymentMethods || { cash: true }) }));
  const rate0 = Number(business.defaultCommissionRate);
  const [commission, setCommission] = useState(String(Math.round((rate0 > 1 ? rate0 / 100 : rate0 > 0 ? rate0 : 0.5) * 100)));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const num = (v: string, max: number) => Math.min(max, Math.max(0, Number(v.replace(',', '.')) || 0));
    setBusy(true);
    try {
      await saveBusiness(business.id, {
        notifications: { ...n, reminderEnabled, reminderTime },
        policies: { ...po, cancellationTimeLimit: num(cancelLimit, 168), cancellationFee: num(cancelFee, 100) / 100, noShowFee: num(noShowFee, 100) / 100 },
        paymentMethods: { ...(business.paymentMethods || {}), ...pay },
        defaultCommissionRate: num(commission, 100) / 100,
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

      <h2 className="form-title">Comissão</h2>
      <label className="field"><span>Taxa de comissão padrão (%)</span><input inputMode="numeric" value={commission} onChange={(e) => setCommission(e.target.value)} placeholder="50" /></label>
      <p className="hint" style={{ marginTop: -6 }}>Percentual padrão de comissão para profissionais. Usado nos relatórios financeiros.</p>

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
