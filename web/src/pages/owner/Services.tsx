import { useEffect, useMemo, useState } from 'react';
import { Page, StaffGate } from '../../components/StaffGate';
import { Sheet, Spinner, toast } from '../../components/ui';
import { createService, deleteService, promoPrice, refreshPromoFlag, updateService, useBusinessPros, watchAllServices, type Pro } from '../../lib/owner';
import { finalPrice, formatDurationSafe, friendlyError, inputMoney, money, parseMoney, plural, promoActive, sessionsOf, validDuration } from '../../lib/format';
import { normalizeText } from '../../lib/cityLocation';
import type { Business, Service } from '../../lib/types';

const DURS = ['15 min', '30 min', '45 min', '1h', '1h30', '2h', '3h'];

const Editor = ({ business, service, pros, categories, names, onClose }: {
  business: Business; service: Service | null; pros: Pro[]; categories: string[];
  /** nomes dos outros servicos, para nao repetir */
  names: string[]; onClose: () => void;
}) => {
  const [name, setName] = useState(service?.name || '');
  const [description, setDescription] = useState(service?.description || '');
  const [price, setPrice] = useState(service ? inputMoney(service.price) : '');
  const [duration, setDuration] = useState(service ? String(service.duration) : '');
  const [category, setCategory] = useState(service?.category || '');
  const [sessions, setSessions] = useState(String(service?.numSessions || 1));
  const [proIds, setProIds] = useState<string[]>(service?.professionalIds || []);
  const [promoOn, setPromoOn] = useState(!!service?.isPromotionActive);
  const [discount, setDiscount] = useState(String(service?.discountPercentage || 10));
  const [active, setActive] = useState(service ? service.active !== false : true);
  const [busy, setBusy] = useState(false);
  const [askDel, setAskDel] = useState(false);

  const p = parseMoney(price, 100000) || 0;
  const pct = Math.min(100, Math.max(0, Number(discount.replace(',', '.')) || 0));
  const n = Math.max(1, Math.floor(Number(sessions) || 1));

  const save = async () => {
    if (!name.trim()) return toast('Digite o nome do serviço.');
    if (names.some((x) => normalizeText(x) === normalizeText(name))) return toast('Já existe um serviço com esse nome.');
    if (p <= 0) return toast('Digite um preço válido.');
    if (!validDuration(duration)) return toast('Confira a duração: use minutos ou horas, como 45 min ou 1h30.');
    if (n > 30) return toast('Um pacote pode ter até 30 sessões.');
    if (!category.trim()) return toast('Informe a categoria (ex.: Cabelo).');
    if (promoOn && (pct <= 0 || pct >= 100)) return toast('O desconto precisa ser entre 1% e 99%.');
    setBusy(true);
    try {
      const data: Record<string, unknown> = {
        name: name.trim(), description: description.trim(), price: p, duration: duration.trim(), category: category.trim(),
        professionalIds: proIds, active,
        isPromotionActive: promoOn, discountPercentage: promoOn ? pct : (service?.discountPercentage || 0),
        promotionalPrice: promoOn ? promoPrice(p, pct) : p,
        numSessions: n,
      };
      if (service) await updateService(business.id, service.id, data);
      else await createService(business.id, data);
      await refreshPromoFlag(business.id).catch(() => undefined);
      toast(service ? 'Serviço atualizado' : 'Serviço criado');
      onClose();
    } catch (e) {
      toast(friendlyError(e));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!service) return;
    setBusy(true);
    try {
      await deleteService(business.id, service.id);
      await refreshPromoFlag(business.id).catch(() => undefined);
      toast('Serviço excluído');
      onClose();
    } catch (e) {
      toast(friendlyError(e));
      setBusy(false);
    }
  };

  const toggle = (id: string) => setProIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  return (
    <Sheet onClose={() => !busy && onClose()} label={service ? 'Editar serviço' : 'Novo serviço'}>
      <h2>{service ? 'Editar serviço' : 'Novo serviço'}</h2>
      <label className="field"><span>Nome</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Corte feminino" /></label>
      <label className="field"><span>Descrição (opcional)</span><textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <div className="row2">
        <label className="field"><span>Preço (R$){n > 1 ? ' do pacote' : ''}</span><input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="50,00" /></label>
        <label className="field"><span>Sessões</span><input inputMode="numeric" value={sessions} onChange={(e) => setSessions(e.target.value)} /></label>
      </div>
      {n > 1 ? <p style={{ fontSize: 13, color: 'var(--cafe-2)', marginTop: -8, marginBottom: 12 }}>Pacote: o cliente escolhe {n} datas de uma vez.</p> : null}
      <label className="field"><span>Duração{n > 1 ? ' de cada sessão' : ''}</span>
        <input value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="Ex.: 45 min" />
      </label>
      <div className="opts" style={{ marginTop: -6, marginBottom: 14 }}>
        {DURS.map((d) => <button key={d} className="chip" aria-pressed={duration === d} onClick={() => setDuration(d)}>{d}</button>)}
      </div>
      <label className="field"><span>Categoria</span>
        <input list="svc-cats" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Ex.: Cabelo" />
        <datalist id="svc-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      </label>

      <h3>Quem faz</h3>
      <p style={{ fontSize: 13, color: 'var(--cafe-2)', marginBottom: 8 }}>{proIds.length ? `${plural(proIds.length, 'selecionado')}` : 'Nenhum marcado: todos os profissionais podem fazer.'}</p>
      <div className="opts">
        {pros.filter((x) => x.active !== false).map((x) => <button key={x.id} className="chip" aria-pressed={proIds.includes(x.id)} onClick={() => toggle(x.id)}>{x.name}</button>)}
      </div>

      <h3>Promoção</h3>
      <div className="toggle-row">
        <span>Desconto ativo</span>
        <button className="switch" role="switch" aria-checked={promoOn} aria-label="Promoção" onClick={() => setPromoOn(!promoOn)} />
      </div>
      {promoOn ? (
        <div className="row2" style={{ alignItems: 'end' }}>
          <label className="field"><span>Desconto (%)</span><input inputMode="numeric" value={discount} onChange={(e) => setDiscount(e.target.value)} /></label>
          <p style={{ marginBottom: 26 }}>Fica <strong>{money(promoPrice(p, pct))}</strong></p>
        </div>
      ) : null}

      <h3>Visibilidade</h3>
      <div className="toggle-row">
        <span>Aparece para os clientes</span>
        <button className="switch" role="switch" aria-checked={active} aria-label="Ativo" onClick={() => setActive(!active)} />
      </div>

      {service ? askDel ? (
        <div className="notice" style={{ margin: '14px 0 0' }}>
          Excluir {service.name} de vez? Os agendamentos já feitos continuam na agenda e nos relatórios.
          <div className="ag-actions">
            <button className="abtn" disabled={busy} onClick={() => setAskDel(false)}>Manter</button>
            <button className="abtn danger" disabled={busy} onClick={remove}>Excluir</button>
          </div>
        </div>
      ) : <button className="btn danger-text" style={{ marginTop: 6 }} disabled={busy} onClick={() => setAskDel(true)}>Excluir serviço</button> : null}

      <div className="actions">
        <button className="btn ghost" disabled={busy} onClick={onClose}>Voltar</button>
        <button className="btn" disabled={busy} onClick={save}>{busy ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </Sheet>
  );
};

const List = ({ business }: { business: Business }) => {
  const promoHint = new URLSearchParams(window.location.search).has('promo');
  const [services, setServices] = useState<Service[] | null>(null);
  const pros = useBusinessPros(business.id) || [];
  const [edit, setEdit] = useState<Service | null | false>(false);
  useEffect(() => watchAllServices(business.id, setServices), [business.id]);
  const cats = useMemo(() => [...new Set((services || []).map((s) => s.category).filter(Boolean) as string[])], [services]);
  const nameOf = (id: string) => pros.find((p) => p.id === id)?.name.split(' ')[0];

  if (services === null) return <Spinner />;
  const sorted = [...services].sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || a.name.localeCompare(b.name));
  return (
    <div className="form-page">
      {promoHint ? <div className="notice" style={{ margin: '0 0 12px' }}>Para criar uma promoção, toque no serviço e ligue <b>Desconto ativo</b>.</div> : null}
      {!sorted.length ? <div className="empty"><h3>Nenhum serviço ainda</h3><p>Cadastre o primeiro para os clientes poderem agendar.</p></div> : (
        <div className="list-box">
          {sorted.map((s) => (
            <button key={s.id} className={`list-row${s.active === false ? ' svc-off' : ''}`} onClick={() => setEdit(s)}>
              <div className="grow">
                <h3>{s.name}</h3>
                <div className="meta">
                  {formatDurationSafe(s.duration) ? <span>⏱️ {formatDurationSafe(s.duration)}</span> : null}
                  {sessionsOf(s) > 1 ? <span className="pkg">{sessionsOf(s)} sessões</span> : null}
                  {promoActive(s) ? <span className="promo-tag">-{s.discountPercentage}%</span> : null}
                  {s.active === false ? <span>Oculto</span> : null}
                </div>
                <div className="meta"><span>{s.professionalIds?.length ? s.professionalIds.map(nameOf).filter(Boolean).join(', ') : 'Todos os profissionais'}</span></div>
              </div>
              <div style={{ textAlign: 'right' }}>
                {promoActive(s) ? <div className="price-old" style={{ marginRight: 0 }}>{money(s.price)}</div> : null}
                <div className={promoActive(s) ? 'price-promo' : 'price'} style={{ marginRight: 0 }}>{money(finalPrice(s))}</div>
              </div>
            </button>
          ))}
        </div>
      )}
      {edit !== false ? <Editor business={business} service={edit} pros={pros} categories={cats} names={services.filter((s) => s.id !== edit?.id).map((s) => s.name)} onClose={() => setEdit(false)} /> : null}
      <div className="save-bar"><button className="btn block" onClick={() => setEdit(null)}>+ Novo serviço</button></div>
    </div>
  );
};

export const Services = () => (
  <StaffGate role="owner">
    {({ business }) => <Page title="Gerenciar Serviços" sub={business.name}><List business={business} /></Page>}
  </StaffGate>
);
