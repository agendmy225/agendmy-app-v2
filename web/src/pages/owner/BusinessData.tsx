import { useEffect, useMemo, useState } from 'react';
import { Page, StaffGate } from '../../components/StaffGate';
import { BusinessMap } from '../../components/LazyMap';
import { toast } from '../../components/ui';
import { geocode, lookupCep, saveBusiness } from '../../lib/owner';
import { friendlyError } from '../../lib/format';
import { cityLocation, isHomeOnly, PRIVATE_ADDRESS } from '../../lib/homeService';
import { OTHER_ID, requestFields } from '../../lib/categoryRequest';
import { normalizeText } from '../../lib/cityLocation';
import { useHome } from '../../lib/home';
import type { Business } from '../../lib/types';

const FIELDS = ['name', 'description', 'category', 'phone', 'instagram', 'email', 'zipCode', 'address', 'addressNumber',
  'addressComplement', 'neighborhood', 'city', 'state'] as const;
type F = Record<(typeof FIELDS)[number], string>;

const Form = ({ business }: { business: Business & { email?: string } }) => {
  const { categories } = useHome();
  const [f, setF] = useState<F>(() => Object.fromEntries(FIELDS.map((k) => [k, String((business as unknown as Record<string, unknown>)[k] || '')])) as F);
  const [area, setArea] = useState(business.categoryRequest?.text || '');
  // o Admin pode responder ao pedido com esta tela aberta: salvar nao pode desfazer a resposta
  useEffect(() => {
    setF((p) => ({ ...p, category: business.category || '' }));
    setArea(business.categoryRequest?.text || '');
  }, [business.category, business.categoryRequest?.text]);
  const [busy, setBusy] = useState(false);
  const [cepMsg, setCepMsg] = useState<string | null>(null);
  const [mapMsg, setMapMsg] = useState<string | null>(null);
  const set = (k: keyof F, v: string) => setF((p) => ({ ...p, [k]: v }));
  const homeOnly = isHomeOnly(business);
  const mapList = useMemo(() => [business], [business]);

  useEffect(() => {
    const c = f.zipCode.replace(/\D/g, '');
    if (c.length !== 8) return;
    setCepMsg('Buscando CEP…');
    lookupCep(c).then((r) => {
      if (!r) {
        setCepMsg('CEP não encontrado. Preencha o endereço à mão.');
        return;
      }
      setCepMsg(null);
      setF((p) => ({
        ...p, address: r.street || p.address, neighborhood: r.neighborhood || p.neighborhood, city: r.city || p.city, state: r.state || p.state,
      }));
    });
  }, [f.zipCode]);

  const save = async () => {
    if (!f.name.trim()) return toast('Digite o nome do estabelecimento.');
    if (!f.category) return toast('Escolha a categoria.');
    let category = f.category;
    if (category === OTHER_ID) {
      if (area.trim().length < 3) return toast('Escreva a sua área.');
      const same = categories.find((c) => c.id !== OTHER_ID && normalizeText(c.name) === normalizeText(area));
      if (same) category = same.id;
    }
    if (!f.city.trim() || !f.state.trim()) return toast('Preencha a cidade e o estado (UF).');
    setBusy(true);
    setMapMsg(null);
    try {
      const data: Record<string, unknown> = Object.fromEntries(FIELDS.map((k) => [k, f[k].trim()]));
      data.category = category;
      Object.assign(data, requestFields(business, category, area.trim()));
      data.state = f.state.trim().toUpperCase().slice(0, 2);
      data.nameLowercase = f.name.trim().toLowerCase();
      if (homeOnly) {
        // so atende na casa do cliente: a rua nao volta para o cadastro publico
        PRIVATE_ADDRESS.forEach((k) => delete data[k]);
        const loc = f.city.trim() !== business.city || data.state !== business.state ? await cityLocation(f.city.trim(), String(data.state)) : null;
        if (loc) data.location = loc;
      } else if (f.address.trim()) {
        let full = f.address.trim();
        if (f.addressNumber.trim()) full += `, ${f.addressNumber.trim()}`;
        if (f.neighborhood.trim()) full += `, ${f.neighborhood.trim()}`;
        full += `, ${f.city.trim()} - ${String(data.state)}`;
        const loc = await geocode(full);
        if (loc) {
          data.location = { latitude: loc.latitude, longitude: loc.longitude };
          setMapMsg(`Endereço encontrado no mapa: ${loc.address}`);
        } else {
          setMapMsg('O endereço não foi encontrado no mapa. O pin continua no lugar anterior. Confira rua, número, bairro, cidade e UF.');
        }
      }
      await saveBusiness(business.id, data);
      toast('Dados salvos');
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const input = (k: keyof F, label: string, props: Record<string, unknown> = {}) => (
    <label className="field"><span>{label}</span>
      <input value={f[k]} onChange={(e) => set(k, e.target.value)} {...props} />
    </label>
  );

  return (
    <div className="form-page">
      <h2 className="form-title">Estabelecimento</h2>
      {input('name', 'Nome')}
      <label className="field"><span>Descrição</span>
        <textarea rows={3} value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="Conte o que vocês fazem de melhor" />
      </label>
      <label className="field"><span>Categoria</span>
        <select className="field-select" value={f.category} onChange={(e) => set('category', e.target.value)}>
          <option value="">Escolha</option>
          {categories.filter((c) => c.id !== OTHER_ID).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          <option value={OTHER_ID}>Não achei a minha área</option>
        </select>
      </label>
      {f.category === OTHER_ID ? (
        <>
          <label className="field"><span>Qual é a sua área?</span>
            <input value={area} maxLength={40} onChange={(e) => setArea(e.target.value)} placeholder="Ex.: Adestrador" />
          </label>
          <p className="hint">{business.categoryRequest ? 'Recebemos o seu pedido. Você já aparece' : 'Ao salvar, você aparece'} para os clientes em "Outros", com a área que escrever aqui. Vamos avisar pelo Suporte quando a sua categoria for definida.</p>
        </>
      ) : null}

      <h2 className="form-title">Contato</h2>
      {input('phone', 'Telefone ou WhatsApp', { type: 'tel', inputMode: 'tel', placeholder: '(16) 99999-9999' })}
      {input('instagram', 'Instagram', { placeholder: '@seuperfil' })}
      {input('email', 'E-mail', { type: 'email', inputMode: 'email' })}

      <h2 className="form-title">Endereço</h2>
      {homeOnly ? <p className="hint">Você atende só na casa do cliente. Os clientes veem apenas a cidade; a rua está guardada e não aparece.</p> : <>
      {input('zipCode', 'CEP', { inputMode: 'numeric', placeholder: '00000-000', maxLength: 9 })}
      {cepMsg ? <p style={{ fontSize: 13, color: 'var(--cafe-2)', marginTop: -8, marginBottom: 12 }}>{cepMsg}</p> : null}
      {input('address', 'Rua')}
      <div className="row2">
        {input('addressNumber', 'Número', { inputMode: 'numeric' })}
        {input('addressComplement', 'Complemento')}
      </div>
      {input('neighborhood', 'Bairro')}
      </>}
      <div className="row2">
        {input('city', 'Cidade')}
        {input('state', 'UF', { maxLength: 2, style: { textTransform: 'uppercase' } })}
      </div>
      {mapMsg ? <div className="notice" style={{ margin: '0 0 12px' }}>{mapMsg}</div> : null}
      {business.location && !homeOnly ? <BusinessMap businesses={mapList} zoom={16} /> : null}
      <div className="save-bar">
        <button className="btn block" disabled={busy} onClick={save}>{busy ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </div>
  );
};

export const BusinessData = () => (
  <StaffGate role="owner">
    {({ business }) => <Page title="Dados e endereço" sub={business.name} back="/negocio/config"><Form key={business.id} business={business} /></Page>}
  </StaffGate>
);
