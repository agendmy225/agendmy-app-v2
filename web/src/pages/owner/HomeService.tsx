// Onde voce atende: no proprio endereco, na casa do cliente (pet shop movel) ou nos dois.
import { useState } from 'react';
import { Page, StaffGate } from '../../components/StaffGate';
import { toast } from '../../components/ui';
import { friendlyError, inputMoney, parseMoney } from '../../lib/format';
import { homeOffer, saveHomeService } from '../../lib/homeService';
import { isPetShop } from '../../lib/petTransport';
import type { Business } from '../../lib/types';

type Mode = 'shop' | 'home' | 'both';
const MODES: [Mode, string, string][] = [
  ['shop', 'No meu endereço', 'O cliente leva o pet até você'],
  ['home', 'Na casa do cliente', 'Pet shop móvel. Seu endereço não aparece'],
  ['both', 'Nos dois', 'O cliente escolhe ao agendar'],
];
const TRAVEL: [number, string][] = [[0, 'Sem'], [15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1h']];

const Form = ({ business }: { business: Business }) => {
  const h = business.homeService;
  const [mode, setMode] = useState<Mode>(homeOffer(business)?.mode || 'shop');
  const [fee, setFee] = useState(h ? inputMoney(h.fee) : '');
  const [travelMin, setTravelMin] = useState(h ? Number(h.travelMin) || 0 : 30);
  const [area, setArea] = useState(h?.area || '');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const value = parseMoney(fee);
    if (mode !== 'shop' && value === null) return toast('Preencha a taxa, até R$ 1.000,00. Use 0 para não cobrar.');
    if (mode === 'home' && !(business.city && business.state)) return toast('Preencha antes a cidade e o estado em Dados e endereço.');
    setBusy(true);
    try {
      await saveHomeService(business, { mode, fee: value ?? 0, travelMin, area: area.trim() });
      toast('Salvo');
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="form-page">
      <div role="radiogroup" aria-label="Onde você atende">
        {MODES.map(([m, label, sub]) => (
          <button key={m} className="lt-opt" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}>
            <i /><span><b>{label}</b><small>{sub}</small></span>
          </button>
        ))}
      </div>
      {mode !== 'shop' ? (
        <>
          <h2 className="form-title">Atendimento em casa</h2>
          <label className="field"><span>Taxa de deslocamento (R$)</span><input inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="20,00" /></label>
          <p className="hint" style={{ marginTop: -6 }}>Use 0 para não cobrar. Em pacotes, o valor é cobrado em cada sessão. A taxa não entra na comissão do profissional.</p>
          <h2 className="form-title">Tempo de deslocamento</h2>
          <div className="opts">
            {TRAVEL.map(([v, label]) => <button key={v} className="chip" aria-pressed={travelMin === v} onClick={() => setTravelMin(v)}>{label}</button>)}
          </div>
          <p className="hint" style={{ marginTop: 8 }}>Fica reservado na agenda entre um cliente e outro. Vale para os próximos agendamentos.</p>
          <h2 className="form-title">Região atendida</h2>
          <label className="field"><span>Onde você atende</span><textarea rows={2} maxLength={200} value={area} onChange={(e) => setArea(e.target.value)} placeholder="Ex.: Somente em Marília" /></label>
          {mode === 'home' ? <p className="hint" style={{ marginTop: -6 }}>Os clientes veem só a sua cidade. A rua fica guardada e volta se você mudar de opção.</p> : null}
        </>
      ) : null}
      <div className="save-bar"><button className="btn block" disabled={busy} onClick={save}>{busy ? 'Salvando…' : 'Salvar'}</button></div>
    </div>
  );
};

export const HomeService = () => (
  <StaffGate role="owner">
    {({ business }) => (
      <Page title="Onde você atende" sub={business.name}>
        {isPetShop(business) ? <Form key={business.id} business={business} />
          : <p className="empty-text" style={{ marginTop: 40 }}>Esta opção é só para estabelecimentos da categoria Pet Shops.</p>}
      </Page>
    )}
  </StaffGate>
);
