// Liga e desliga a cobranca da mensalidade para os donos (Admin > Inadimplentes).
import { useEffect, useState } from 'react';
import { toast } from '../../components/ui';
import { billingConfig, billingError } from '../../lib/billing';

export const BillingSwitch = () => {
  const [open, setOpen] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // sem a funcao publicada, o quadro nao aparece
    billingConfig().then((r) => setOpen(r.open)).catch(() => undefined);
  }, []);
  if (open === null) return null;
  const change = async () => {
    if (!window.confirm(open
      ? 'Desligar? Os donos não poderão fazer novos pagamentos. Quem já tem cartão cadastrado continua sendo cobrado.'
      : 'Ligar a cobrança para todos os donos? Eles já poderão pagar com cartão ou Pix de verdade.')) return;
    setBusy(true);
    try {
      setOpen((await billingConfig(!open)).open);
    } catch (e) {
      toast(billingError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card" style={{ margin: '12px 16px 0' }}>
      <div className="toggle-row">
        <span>Cobrança da mensalidade</span>
        <button className="switch" role="switch" aria-checked={open} aria-label="Cobrança da mensalidade" disabled={busy} onClick={change} />
      </div>
      <p className="hint" style={{ margin: 0 }}>{open ? 'Os donos podem pagar com cartão e Pix.' : 'Desligada: só o administrador consegue testar.'}</p>
    </div>
  );
};
