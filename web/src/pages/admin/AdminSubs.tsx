// Admin > Categorias: subcategorias de uma categoria e pedidos de especialidade nova.
import { useEffect, useState } from 'react';
import { useAuth } from '../../auth';
import { MI, Sheet, Spinner, toast } from '../../components/ui';
import { saveSubs, slugify } from '../../lib/admin';
import { MAX_PER_CATEGORY, activeSubs, findSubByName } from '../../lib/subcategories';
import { answerSubRequest, watchSubRequests, type SubRequest } from '../../lib/subcategoryRequest';
import { plural } from '../../lib/format';
import type { Category, Subcategory } from '../../lib/types';

/** Pedidos de especialidade em tempo real. */
export const useSubRequests = () => {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const [list, setList] = useState<SubRequest[]>([]);
  useEffect(() => (isAdmin ? watchSubRequests(setList) : undefined), [isAdmin]);
  return list;
};

const FULL = `Já são ${MAX_PER_CATEGORY} subcategorias ativas. Desligue uma antes.`;

const newSub = (subs: Subcategory[], name: string): Subcategory => {
  let id = slugify(name) || `sub-${Date.now()}`;
  if (subs.some((s) => s.id === id)) id = `${id}-${Date.now().toString(36)}`;
  return { id, name: name.trim(), active: true };
};

/** Criar, renomear, ligar e desligar as subcategorias de uma categoria. */
export const SubsSheet = ({ category, fromDb, onClose }: { category: Category; fromDb: boolean; onClose: () => void }) => {
  const subs = category.subs || [];
  const [name, setName] = useState('');
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const full = activeSubs(category).length >= MAX_PER_CATEGORY;
  const save = async (next: Subcategory[]) => {
    setBusy(true);
    try {
      await saveSubs(fromDb, category.id, next);
      return true;
    } catch {
      toast('Não foi possível salvar. Tente de novo.');
      return false;
    } finally {
      setBusy(false);
    }
  };
  const taken = (n: string, except?: string) => {
    const s = findSubByName(subs.filter((x) => x.id !== except), n);
    if (s) toast(s.active ? `"${s.name}" já existe.` : `"${s.name}" já existe e está desligada.`);
    return !!s;
  };
  const add = async () => {
    if (!name.trim()) return toast('Escreva o nome da subcategoria.');
    if (taken(name)) return;
    if (full) return toast(FULL);
    if (await save([...subs, newSub(subs, name)])) setName('');
  };
  const rename = async () => {
    if (!edit) return;
    if (!edit.name.trim()) return toast('Escreva o nome da subcategoria.');
    if (taken(edit.name, edit.id)) return;
    if (await save(subs.map((s) => (s.id === edit.id ? { ...s, name: edit.name.trim() } : s)))) setEdit(null);
  };
  const toggle = (s: Subcategory) => {
    if (!s.active && full) return toast(FULL);
    save(subs.map((x) => (x.id === s.id ? { ...x, active: !x.active } : x)));
  };
  return (
    <Sheet onClose={onClose} label={`Subcategorias de ${category.name}`}>
      <h2>Subcategorias de {category.name}</h2>
      <div className="sub-list">
        {subs.map((s) => (edit?.id === s.id ? (
          <div key={s.id} className="sub-row">
            <input value={edit.name} maxLength={30} autoFocus aria-label="Nome da subcategoria" onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            <button className="btn small" disabled={busy} onClick={rename}>Salvar</button>
            <button className="btn small ghost" disabled={busy} onClick={() => setEdit(null)}>Cancelar</button>
          </div>
        ) : (
          <div key={s.id} className={`sub-row${s.active ? '' : ' off'}`}>
            <span className="nm">{s.name}</span>
            <button aria-label={`Renomear ${s.name}`} disabled={busy} onClick={() => setEdit({ id: s.id, name: s.name })}><MI n="edit" size={20} color="var(--action)" /></button>
            <button className="switch" role="switch" aria-checked={s.active} aria-label={`Ativar ${s.name}`} disabled={busy} onClick={() => toggle(s)} />
          </div>
        )))}
        {!subs.length ? <p className="empty-text">Nenhuma subcategoria ainda.</p> : null}
      </div>
      <div className="sub-row" style={{ marginTop: 12 }}>
        <input value={name} maxLength={30} placeholder="Nova subcategoria" aria-label="Nova subcategoria" onChange={(e) => setName(e.target.value)} />
        <button className="btn small" disabled={busy} onClick={add}>Adicionar</button>
      </div>
      <p className="sub-note">Os clientes só veem a subcategoria quando algum estabelecimento já marcou ela. Desligar não apaga a escolha dos donos.</p>
    </Sheet>
  );
};

/** Pedidos de especialidade: criar, encaixar em uma que ja existe ou recusar. */
export const SubRequests = ({ categories, fromDb, requests }: { categories: Category[]; fromDb: boolean; requests: SubRequest[] }) => {
  const { user } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [fit, setFit] = useState<{ request: SubRequest; sub: string } | null>(null);
  const catOf = (r: SubRequest) => categories.find((c) => c.id === r.category);
  const answer = async (r: SubRequest, get: () => Promise<Subcategory | null>) => {
    if (!user) return;
    setBusy(r.key);
    try {
      const sub = await get();
      const notWarned = await answerSubRequest(r, sub, user.uid);
      const done = sub ? `Pronto! Agora em "${sub.name}".` : 'Pedido recusado.';
      toast(notWarned ? `${done} A mensagem não chegou para ${plural(notWarned, 'dono')}.` : done);
    } catch {
      toast('Não foi possível responder ao pedido. Tente de novo.');
    } finally {
      setBusy(null);
    }
  };
  const create = (r: SubRequest) => {
    const c = catOf(r);
    if (!c) return toast('Essa categoria não existe mais.');
    const subs = c.subs || [];
    const same = findSubByName(subs, r.text);
    if (same?.active) return answer(r, async () => same);
    if (activeSubs(c).length >= MAX_PER_CATEGORY) return toast(FULL);
    const sub = same ? { ...same, active: true } : newSub(subs, r.text);
    answer(r, async () => {
      await saveSubs(fromDb, c.id, same ? subs.map((s) => (s.id === same.id ? sub : s)) : [...subs, sub]);
      return sub;
    });
  };
  const refuse = (r: SubRequest) => {
    if (!window.confirm(`Recusar a especialidade "${r.text}"? O dono recebe uma mensagem. O estabelecimento continua no ar.`)) return;
    answer(r, async () => null);
  };
  const saveFit = () => {
    const s = fit && activeSubs(catOf(fit.request)).find((x) => x.id === fit.sub);
    if (!fit || !s) return toast('Escolha a subcategoria.');
    setFit(null);
    answer(fit.request, async () => s);
  };
  if (!requests.length) return null;
  return (
    <section aria-label="Pedidos de subcategoria" style={{ marginBottom: 20 }}>
      <h3 className="sub-h">Pedidos de subcategoria ({requests.length})</h3>
      {requests.map((r) => (
        <div key={r.key} className="adm-card">
          <b>{r.text}</b>
          <small>Em {catOf(r)?.name || r.category}. {r.businesses.length === 1 ? '1 estabelecimento pediu' : `${r.businesses.length} estabelecimentos pediram`}</small>
          {r.businesses.map((b) => <small key={b.id} className="det">{[b.name, [b.city, b.state].filter(Boolean).join(' - ')].filter(Boolean).join(', ')}</small>)}
          {busy === r.key ? <Spinner /> : (
            <div className="req-actions">
              <button className="btn small" onClick={() => create(r)}>Criar subcategoria</button>
              {activeSubs(catOf(r)).length ? <button className="btn small ghost" onClick={() => setFit({ request: r, sub: '' })}>Encaixar em uma que já existe</button> : null}
              <button className="btn small ghost" onClick={() => refuse(r)}>Recusar</button>
            </div>
          )}
        </div>
      ))}
      {fit ? (
        <Sheet onClose={() => setFit(null)} label="Encaixar o pedido">
          <h2>Encaixar "{fit.request.text}"</h2>
          <label className="field"><span>Subcategoria</span>
            <select className="field-select" value={fit.sub} onChange={(e) => setFit({ ...fit, sub: e.target.value })}>
              <option value="">Escolha</option>
              {activeSubs(catOf(fit.request)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <p className="hint">O estabelecimento passa a aparecer nela na hora, e o dono recebe uma mensagem.</p>
          <div className="actions">
            <button className="btn ghost" onClick={() => setFit(null)}>Cancelar</button>
            <button className="btn" onClick={saveFit}>Encaixar</button>
          </div>
        </Sheet>
      ) : null}
    </section>
  );
};
