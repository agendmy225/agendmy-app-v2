import { useEffect, useMemo, useState } from 'react';
import { Page, StaffGate } from '../../components/StaffGate';
import { BusinessMap } from '../../components/LazyMap';
import { toast } from '../../components/ui';
import { geocode, lookupCep, saveBusiness } from '../../lib/owner';
import { EMAIL_ERROR, fakeTeamName, friendlyError, PHONE_ERROR, TEAM_NAME_ERROR, validEmail, validPhone } from '../../lib/format';
import { cityLocation, isHomeOnly, PRIVATE_ADDRESS } from '../../lib/homeService';
import { OTHER_ID, requestFields } from '../../lib/categoryRequest';
import { normalizeText } from '../../lib/cityLocation';
import { useHome } from '../../lib/home';
import { MAX_PER_BUSINESS, activeSubs, findCategory, findSubByName } from '../../lib/subcategories';
import { subRequestFields } from '../../lib/subcategoryRequest';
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
  // especialidades: a troca de categoria comeca do zero, e a resposta do Admin entra sozinha
  const [subs, setSubs] = useState<string[]>(business.subcategories || []);
  const [subText, setSubText] = useState(business.subcategoryRequest?.text || '');
  const [askSub, setAskSub] = useState(!!business.subcategoryRequest);
  useEffect(() => {
    setSubs(business.subcategories || []);
    setSubText(business.subcategoryRequest?.text || '');
    setAskSub(!!business.subcategoryRequest);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(business.subcategories || []).join(), business.subcategoryRequest?.text]);
  const cat = f.category === OTHER_ID ? undefined : findCategory(categories, f.category);
  const options = activeSubs(cat);
  const picked = options.filter((s) => subs.includes(s.id)).length;
  const pickCategory = (v: string) => {
    set('category', v);
    const same = !!v && findCategory(categories, v)?.id === findCategory(categories, business.category)?.id;
    setSubs(same ? business.subcategories || [] : []);
    setSubText((same && business.subcategoryRequest?.text) || '');
    setAskSub(same && !!business.subcategoryRequest);
  };
  const toggleSub = (id: string) => {
    if (subs.includes(id)) return setSubs(subs.filter((x) => x !== id));
    if (picked + (askSub ? 1 : 0) >= MAX_PER_BUSINESS) return toast(`Escolha até ${MAX_PER_BUSINESS} especialidades.`);
    setSubs([...subs, id]);
  };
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
    if (f.name.trim() !== business.name && fakeTeamName(f.name)) return toast(TEAM_NAME_ERROR);
    if (!f.category) return toast('Escolha a categoria.');
    if (f.phone.trim() && !validPhone(f.phone)) return toast(PHONE_ERROR);
    if (f.email.trim() && !validEmail(f.email)) return toast(EMAIL_ERROR);
    let category = f.category;
    if (category === OTHER_ID) {
      if (area.trim().length < 3) return toast('Escreva a sua área.');
      const same = categories.find((c) => c.id !== OTHER_ID && normalizeText(c.name) === normalizeText(area));
      if (same) category = same.id;
    }
    let special = category === f.category && cat ? subs : [];
    let wanted = category === f.category && cat && askSub ? subText.trim() : '';
    if (askSub && cat && wanted.length < 3) return toast('Escreva a sua especialidade.');
    const known = wanted ? findSubByName(options, wanted) : undefined;
    if (known) {
      special = [...new Set([...special, known.id])];
      wanted = '';
    }
    if (!f.city.trim() || !f.state.trim()) return toast('Preencha a cidade e o estado (UF).');
    setBusy(true);
    setMapMsg(null);
    try {
      const data: Record<string, unknown> = Object.fromEntries(FIELDS.map((k) => [k, f[k].trim()]));
      data.category = category;
      Object.assign(data, requestFields(business, category, area.trim()));
      data.subcategories = special;
      Object.assign(data, subRequestFields(business, cat?.id || '', wanted));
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
        <select className="field-select" value={f.category} onChange={(e) => pickCategory(e.target.value)}>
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
      {cat ? (
        <div className="field" role="group" aria-label="Especialidades">
          <span>Especialidades (até {MAX_PER_BUSINESS})</span>
          <p className="hint">Marque só o que vocês fazem. É por aqui que o cliente encontra você dentro de {cat.name}.</p>
          <div className="opts">
            {options.map((s) => <button type="button" key={s.id} className="chip" aria-pressed={subs.includes(s.id)} onClick={() => toggleSub(s.id)}>{s.name}</button>)}
            <button type="button" className="chip" aria-pressed={askSub} onClick={() => {
              if (!askSub && picked >= MAX_PER_BUSINESS) return toast(`Escolha até ${MAX_PER_BUSINESS} especialidades.`);
              setAskSub(!askSub);
            }}>Não achei a minha</button>
          </div>
          {askSub ? (
            <label className="field" style={{ marginTop: 12 }}><span>Qual é a sua especialidade?</span>
              <input value={subText} maxLength={30} onChange={(e) => setSubText(e.target.value)} placeholder="Ex.: Tranças" />
              <p className="hint" style={{ marginTop: 6 }}>{business.subcategoryRequest ? 'Recebemos o seu pedido.' : 'Ao salvar, o pedido vai para o AgendMy.'} Vamos avisar pelo Suporte quando ela for definida.</p>
            </label>
          ) : null}
        </div>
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
