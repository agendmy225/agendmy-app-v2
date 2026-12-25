// Leva e traz: o dono do pet shop liga, define os valores e a regiao atendida.
import { useState } from 'react';
import { Page, StaffGate } from '../../components/StaffGate';
import { toast } from '../../components/ui';
import { saveBusiness } from '../../lib/owner';
import { friendlyError } from '../../lib/format';
import { isPetShop } from '../../lib/petTransport';
import type { Business } from '../../lib/types';

const show = (v?: number) => (Number(v) || 0).toFixed(2).replace('.', ',');
/** "25", "25,00", "R$ 1.025,00"; vazio ou invalido: null */
const parse = (text: string) => {
  const t = text.replace(/R\$|\s/g, '');
  if (!/^(\d+|\d{1,3}(\.\d{3})+)([.,]\d{1,2})?$/.test(t)) return null;
  const v = Number(t.includes(',') || /\.\d{3}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t);
  return v <= 1000 ? v : null;
};

const Form = ({ business }: { business: Business }) => {
  const t = business.petTransport;
  const [enabled, setEnabled] = useState(t?.enabled === true);
  const [roundTrip, setRoundTrip] = useState(t ? show(t.roundTrip) : '');
  const [oneWay, setOneWay] = useState(t ? show(t.oneWay) : '');
  const [area, setArea] = useState(t?.area || '');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const both = parse(roundTrip);
    const one = parse(oneWay);
    if (enabled && (both === null || one === null)) return toast('Preencha os dois valores, até R$ 1.000,00. Use 0 para grátis.');
    setBusy(true);
    try {
      await saveBusiness(business.id, { petTransport: { enabled, roundTrip: both ?? 0, oneWay: one ?? 0, area: area.trim() } });
      toast(enabled ? 'Leva e traz ligado' : 'Leva e traz desligado');
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="form-page">
      <div className="card" style={{ margin: 0 }}>
        <div className="toggle-row">
          <span><b>Oferecer leva e traz</b><small className="lt-sub">Os clientes escolhem ao agendar</small></span>
          <button className="switch" role="switch" aria-checked={enabled} aria-label="Oferecer leva e traz" onClick={() => setEnabled(!enabled)} />
        </div>
      </div>
      {enabled ? (
        <>
          <h2 className="form-title">Valores</h2>
          <label className="field"><span>Buscar e entregar, ida e volta (R$)</span><input inputMode="decimal" value={roundTrip} onChange={(e) => setRoundTrip(e.target.value)} placeholder="25,00" /></label>
          <label className="field"><span>Só buscar ou só entregar (R$)</span><input inputMode="decimal" value={oneWay} onChange={(e) => setOneWay(e.target.value)} placeholder="15,00" /></label>
          <p className="hint" style={{ marginTop: -6 }}>Use 0 para oferecer grátis. Em pacotes, o valor é cobrado em cada sessão. A taxa não entra na comissão do profissional.</p>
          <h2 className="form-title">Região atendida</h2>
          <label className="field"><span>Onde você busca e entrega</span><textarea rows={3} maxLength={200} value={area} onChange={(e) => setArea(e.target.value)} placeholder="Ex.: Somente em Marília" /></label>
          <p className="hint" style={{ marginTop: -6 }}>O horário agendado é o do atendimento. Combine com o cliente a hora de buscar o pet.</p>
        </>
      ) : null}
      <div className="save-bar"><button className="btn block" disabled={busy} onClick={save}>{busy ? 'Salvando…' : 'Salvar'}</button></div>
    </div>
  );
};

export const PetTransport = () => (
  <StaffGate role="owner">
    {({ business }) => (
      <Page title="Leva e traz" sub={business.name}>
        {isPetShop(business) ? <Form key={business.id} business={business} />
          : <p className="empty-text" style={{ marginTop: 40 }}>O leva e traz é só para estabelecimentos da categoria Pet Shops.</p>}
      </Page>
    )}
  </StaffGate>
);
