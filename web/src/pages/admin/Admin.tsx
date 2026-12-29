// Painel Admin: igual ao AdminPanelScreen e telas de admin do app.
import { BillingSwitch } from './BillingSwitch';
import { plural, reviewsText } from '../../lib/format';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { doc, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { useAuth } from '../../auth';
import { Img, MI, Sheet, Spinner, toast } from '../../components/ui';
import { pickFile } from '../../lib/upload';
import { loadSealRows, SEAL_RULES, setSealMode, syncSeals, type SealMode, type SealRow } from '../../lib/seal';
import { Seal } from '../../components/Seal';
import {
  deleteBanner, moveBanner, prepareBannerImage, saveBanner, setBannerActive, watchBanners, type Banner,
} from '../../lib/banners';
import { answerAreaRequest, OTHER_ID, watchAreaRequests, type AreaRequest } from '../../lib/categoryRequest';
import { normalizeText } from '../../lib/cityLocation';
import { fmtDate, subscriptionView, type SubView } from '../../lib/subscription';
import { useLiveReload } from '../../lib/live';
import {
  allAppointments, allBusinesses, allReviews, allUsers, countDevices, getAllBusinesses, getAllReviews, getAllUsers, getAnalytics, moveCategory, saveCategory, sendAnnouncement,
  setCategoryActive, updateBiz, watchAllCategories, watchAnnouncements,
  type AdminAnn, type AdminBiz, type AdminReview, type AdminUser, type Analytics, type Audience, type RankItem,
} from '../../lib/admin';
import type { Category } from '../../lib/types';
import { activeSubs } from '../../lib/subcategories';
import { SubRequests, SubsSheet, useSubRequests } from './AdminSubs';

const p2 = (n: number) => String(n).padStart(2, '0');
const fdt = (d: Date | null) => (d ? `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}` : 'agora');
const money = (v: number) => {
  const [i, dd] = v.toFixed(2).split('.');
  return `R$ ${i.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dd}`;
};
const DAY = 864e5;

export const Header = ({ icon, title, sub, back = '/admin' }: { icon: string; title: string; sub?: ReactNode; back?: string }) => {
  const nav = useNavigate();
  return (
    <header className="ann-header">
      <button className="ann-back" aria-label="Voltar" onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav(back))}><MI n="arrow-back" size={26} /></button>
      <MI n={icon} size={30} />
      <h1 style={{ fontSize: 20 }}>{title}</h1>
      {sub ? <p>{sub}</p> : null}
    </header>
  );
};

export const AdminGate = ({ children }: { children: ReactNode }) => {
  const { profile, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <Spinner />;
  if (!profile) return <Navigate to={`/entrar?volta=${encodeURIComponent(loc.pathname)}`} replace />;
  if (profile.role !== 'admin') {
    return (
      <div className="empty" style={{ paddingTop: 80 }}>
        <MI n="lock" size={64} color="var(--light-text)" />
        <h3 style={{ marginTop: 12 }}>Acesso restrito</h3>
        <p>Esta área é exclusiva para administradores.</p>
        <Link to="/" className="btn" style={{ marginTop: 12 }}>Voltar</Link>
      </div>
    );
  }
  return <>{children}</>;
};

const SearchBox = ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) => (
  <div className="search-box">
    <MI n="search" />
    <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    {value ? <button aria-label="Limpar" onClick={() => onChange('')}><MI n="close" size={20} color="var(--light-text)" /></button> : null}
  </div>
);

// ---------------- Painel ----------------
const SECTIONS = [
  ['store', 'Estabelecimentos', 'Editar, dar nota, destacar e falar com o dono', '/admin/estabelecimentos'],
  ['money-off', 'Inadimplentes', 'Donos com pagamento pendente', '/admin/inadimplentes'],
  ['people', 'Usuários', 'Login, senha e mensagem', '/admin/usuarios'],
  ['insights', 'Analytics', 'Por cidade e estado', '/admin/analytics'],
  ['star-rate', 'Avaliações', 'Aprovar e tirar avaliações', '/admin/avaliacoes'],
  ['category', 'Categorias', 'Gerenciar categorias de serviço', '/admin/categorias'],
  ['view-carousel', 'Propagandas', 'Carrossel do topo da tela inicial', '/admin/propagandas'],
  ['verified', 'Selo AgendMy', 'Quem é recomendado e dar ou tirar o selo', '/admin/selo'],
  ['support-agent', 'Suporte', 'Conversas com donos, clientes e profissionais', '/admin/suporte'],
  ['campaign', 'Comunicados', 'Enviar notificações', '/admin/comunicados'],
];
/** Pedidos de categoria nova em tempo real. */
const useAreaRequests = () => {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const [list, setList] = useState<AreaRequest[]>([]);
  useEffect(() => (isAdmin ? watchAreaRequests(setList) : undefined), [isAdmin]);
  return list;
};

export const AdminPanel = () => {
  const requests = useAreaRequests().length + useSubRequests().length;
  return (
    <AdminGate>
      <Header icon="admin-panel-settings" title="Painel Admin" sub="Controle geral do AgendMy" back="/negocio" />
      <div style={{ padding: 16 }}>
        {SECTIONS.map(([icon, label, desc, to]) => (
          <Link key={to} to={to} className="adm-item">
            <span className="adm-ic"><MI n={icon} size={22} color="var(--primary)" /></span>
            <span className="tx"><b>{label}</b><small>{desc}</small></span>
            {to === '/admin/categorias' && requests ? <span className="menu-badge" aria-label={`${plural(requests, 'pedido')} de categoria`}>{requests}</span> : null}
            <MI n="chevron-right" color="var(--light-text)" />
          </Link>
        ))}
      </div>
    </AdminGate>
  );
};

// ---------------- Estabelecimentos ----------------
export const AdminEstablishments = () => {
  const [list, setList] = useState<AdminBiz[] | null>(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => {
    getAllBusinesses().then(setList).catch(() => setList((l) => l || []));
  }, []);
  useEffect(load, [load]);
  useLiveReload(() => [allBusinesses()], load);
  const toggle = async (b: AdminBiz) => {
    if (!window.confirm(`Deseja ${b.active ? 'desativar' : 'ativar'} o estabelecimento "${b.name}"?`)) return;
    setBusy(b.id);
    try {
      await updateBiz(b.id, { active: !b.active, ...(b.active ? {} : { suspendedForPayment: false }), updatedAt: serverTimestamp() });
      setList((l) => (l || []).map((x) => (x.id === b.id ? { ...x, active: !b.active } : x)));
    } catch {
      toast('Não foi possível atualizar o estabelecimento.');
    } finally {
      setBusy(null);
    }
  };
  const all = list || [];
  const t = normalizeText(q);
  const shown = t ? all.filter((b) => normalizeText(`${b.name} ${b.city || ''}`).includes(t)) : all;
  const act = all.filter((b) => b.active).length;
  return (
    <AdminGate>
      <Header icon="store" title="Estabelecimentos" sub={`${all.length} no total - ${plural(act, 'ativo')}, ${plural(all.length - act, 'inativo')}`} />
      <SearchBox value={q} onChange={setQ} placeholder="Buscar por nome ou cidade" />
      {list === null ? <Spinner text="Carregando estabelecimentos..." /> : (
        <div style={{ padding: '0 16px 24px' }}>
          {!shown.length ? <p className="empty-text">Nenhum estabelecimento encontrado.</p> : shown.map((b) => (
            <div key={b.id} className="adm-card row">
              <Link to={`/admin/estabelecimentos/${b.id}`} style={{ flex: 1, minWidth: 0 }}>
                <b className="ell">{b.name || 'Sem nome'}</b>
                <small className="ell">{[b.city, b.state].filter(Boolean).join(' - ') || 'Sem cidade'}{b.rating ? ` - ${b.rating.toFixed(1)} estrelas` : ''}</small>
                <span className="adm-status" style={{ color: b.active ? 'var(--success)' : 'var(--error)' }}><i style={{ background: b.active ? 'var(--success)' : 'var(--error)' }} />{b.active ? 'Ativo' : 'Inativo'}</span>
              </Link>
              <Link to={`/admin/estabelecimentos/${b.id}`} className="adm-link" aria-label={`Gerenciar ${b.name}`}><MI n="edit" size={20} color="var(--primary)" /></Link>
              <button className="adm-toggle" style={{ background: b.active ? 'var(--brand-red)' : 'var(--action)' }} disabled={busy === b.id} onClick={() => toggle(b)}>
                {busy === b.id ? '…' : b.active ? 'Desativar' : 'Ativar'}
              </button>
            </div>
          ))}
        </div>
      )}
    </AdminGate>
  );
};

// ---------------- Inadimplentes ----------------
type OF = 'overdue' | 'suspended' | 'ending' | 'trial' | 'active' | 'exempt' | 'all';
const OFILTERS: [OF, string][] = [['overdue', 'Atrasados'], ['suspended', 'Suspensos'], ['ending', 'Teste acabando'], ['trial', 'Em teste'], ['active', 'Em dia'], ['exempt', 'Isentos'], ['all', 'Todos']];
const oMatch = (v: SubView, f: OF) => {
  if (f === 'all') return true;
  if (f === 'exempt') return v.exempt;
  if (v.exempt) return false;
  if (f === 'overdue') return v.status === 'past_due';
  if (f === 'suspended') return v.status === 'suspended';
  if (f === 'ending') return v.status === 'trial' && v.daysLeft !== null && v.daysLeft <= 7;
  if (f === 'trial') return v.status === 'trial';
  return v.status === 'active';
};
interface ORow { b: AdminBiz; owner?: AdminUser; v: SubView }
export const AdminOverdue = () => {
  const [rows, setRows] = useState<ORow[] | null>(null);
  const [f, setF] = useState<OF>('overdue');
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [biz, users] = await Promise.all([getAllBusinesses(), getAllUsers()]);
    const byUid = new Map(users.map((u) => [u.uid, u]));
    setRows(biz.map((b) => ({ b, owner: b.ownerId ? byUid.get(b.ownerId) : undefined, v: subscriptionView(b.raw) })));
  }, []);
  useEffect(() => {
    load().catch(() => setRows([]));
  }, [load]);
  useLiveReload(() => [allBusinesses(), allUsers()], () => { load().catch(() => undefined); });
  const run = async (r: ORow, msg: string, data: Record<string, unknown>) => {
    if (!window.confirm(msg)) return;
    setBusy(r.b.id);
    try {
      // liberar, dar mais teste ou isentar tambem tira a suspensao por falta de pagamento
      const back = r.b.raw.suspendedForPayment === true && data['subscription.exempt'] !== false ? { suspendedForPayment: false, active: true } : {};
      await updateDoc(doc(db, 'businesses', r.b.id), { ...data, ...back });
      await load();
    } catch {
      toast('Não foi possível atualizar este negócio.');
    } finally {
      setBusy(null);
    }
  };
  const release30 = (r: ORow) => run(r, `Liberar "${r.b.name}" por 30 dias, mesmo sem pagamento?`, {
    'subscription.status': 'active', 'subscription.manualUntil': Timestamp.fromDate(new Date(Date.now() + 30 * DAY)), 'subscription.overdueSince': null,
  });
  const trial7 = (r: ORow) => {
    const base = r.v.trialEndsAt && r.v.trialEndsAt.getTime() > Date.now() ? r.v.trialEndsAt.getTime() : Date.now();
    run(r, `Dar mais 7 dias de teste para "${r.b.name}"?`, {
      'subscription.status': 'trial', 'subscription.trialEndsAt': Timestamp.fromDate(new Date(base + 7 * DAY)), 'subscription.overdueSince': null,
    });
  };
  const exempt = (r: ORow) => (r.v.exempt
    ? run(r, `"${r.b.name}" volta a pagar mensalidade. Confirmar?`, { 'subscription.exempt': false })
    : run(r, `"${r.b.name}" não vai pagar mensalidade nem ser suspenso. Confirmar?`, { 'subscription.exempt': true, 'subscription.overdueSince': null, ...(r.v.status === 'suspended' ? { 'subscription.status': 'active' } : {}) }));
  const all = rows || [];
  const count = (k: OF) => all.filter((r) => oMatch(r.v, k)).length;
  return (
    <AdminGate>
      <Header icon="money-off" title="Inadimplentes" sub={`${plural(count('overdue'), 'atrasado')} - ${plural(count('suspended'), 'suspenso')} - ${count('ending')} com teste acabando`} />
      <BillingSwitch />
      <div className="fchips wrap">
        {OFILTERS.map(([k, l]) => <button key={k} className={`fchip${f === k ? ' active' : ''}`} onClick={() => setF(k)}>{l} ({count(k)})</button>)}
      </div>
      {rows === null ? <Spinner /> : (
        <div style={{ padding: '12px 16px 24px' }}>
          {!all.filter((r) => oMatch(r.v, f)).length ? <p className="empty-text">Nenhum negócio nesta situação.</p> : all.filter((r) => oMatch(r.v, f)).map((r) => (
            <div key={r.b.id} className="adm-card">
              <div className="adm-top"><b className="ell">{r.b.name || 'Sem nome'}</b><span className="badge" style={{ background: r.v.color }}>{r.v.label}</span></div>
              <small className="ell">{r.owner ? `${r.owner.name || 'Sem nome'} - ${r.owner.email}` : 'Dono não encontrado'}</small>
              {r.b.phone ? <small>Tel: {r.b.phone}</small> : null}
              {r.v.status === 'trial' && !r.v.exempt ? <small className="det">Teste até {fmtDate(r.v.trialEndsAt)} ({plural(r.v.daysLeft ?? 0, 'dia')})</small> : null}
              {r.v.status === 'past_due' && !r.v.exempt ? <small className="det" style={{ color: 'var(--warning)' }}>{plural(r.v.overdueDays ?? 0, 'dia')} de atraso</small> : null}
              {r.v.paidCount > 0 ? <small className="det">{plural(r.v.paidCount, 'mensalidade paga', 'mensalidades pagas')}</small> : null}
              <div className="adm-actions">
                {busy === r.b.id ? <Spinner /> : (
                  <>
                    {!r.v.exempt && r.v.status !== 'active' ? <button onClick={() => release30(r)}>Liberar 30 dias</button> : null}
                    {!r.v.exempt ? <button onClick={() => trial7(r)}>+7 dias teste</button> : null}
                    <button onClick={() => exempt(r)}>{r.v.exempt ? 'Remover isenção' : 'Isentar'}</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </AdminGate>
  );
};

// ---------------- Usuarios ----------------
type UF = 'all' | 'client' | 'owner' | 'professional';
const typeLabel = (t: AdminUser['userType']) => (t === 'owner' ? 'Proprietário' : t === 'client' ? 'Cliente' : t === 'professional' ? 'Profissional' : 'Sem tipo');
export const AdminUsers = () => {
  const [list, setList] = useState<AdminUser[] | null>(null);
  const [q, setQ] = useState('');
  const [f, setF] = useState<UF>('all');
  const load = useCallback(() => {
    getAllUsers().then(setList).catch(() => setList((l) => l || []));
  }, []);
  useEffect(load, [load]);
  useLiveReload(() => [allUsers()], load);
  const all = list || [];
  const n = (k: UF) => (k === 'all' ? all.length : all.filter((u) => u.userType === k).length);
  const t = normalizeText(q);
  const shown = all.filter((u) => (f === 'all' || u.userType === f) && (!t || normalizeText(`${u.name} ${u.email}`).includes(t)));
  const FL: [UF, string][] = [['all', 'Todos'], ['client', 'Clientes'], ['owner', 'Proprietários'], ['professional', 'Profissionais']];
  return (
    <AdminGate>
      <Header icon="people" title="Usuários" sub={`${all.length} no total - ${plural(n('client'), 'cliente')}, ${plural(n('owner'), 'proprietário')}`} />
      <div className="fchips wrap">{FL.map(([k, l]) => <button key={k} className={`fchip${f === k ? ' active' : ''}`} onClick={() => setF(k)}>{l} ({n(k)})</button>)}</div>
      <SearchBox value={q} onChange={setQ} placeholder="Buscar por nome ou e-mail" />
      {list === null ? <Spinner text="Carregando usuários..." /> : (
        <div style={{ padding: '0 16px 24px' }}>
          {!shown.length ? <p className="empty-text">Nenhum usuário encontrado.</p> : shown.map((u) => (
            <Link key={u.uid} to={`/admin/usuarios/${u.uid}`} className="adm-card row">
              <span className="adm-ic"><MI n={u.userType === 'owner' ? 'store' : u.userType === 'professional' ? 'badge' : 'person'} size={22} color="var(--primary)" /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="adm-top"><b className="ell">{u.name || 'Sem nome'}</b>{u.role === 'admin' ? <span className="badge" style={{ background: 'var(--brand-red)' }}>Admin</span> : null}</div>
                <small className="ell">{u.email || 'Sem e-mail'}</small>
                <small>{typeLabel(u.userType)} - desde {u.createdAt ? u.createdAt.toLocaleDateString('pt-BR') : 'data desconhecida'}</small>
                {u.userType === 'owner' ? <small style={{ color: u.businessId ? 'var(--success)' : 'var(--warning)', fontWeight: 600 }}>{u.businessId ? 'Negócio cadastrado' : 'Ainda sem negócio'}</small> : null}
              </div>
              <MI n="chevron-right" color="var(--light-text)" />
            </Link>
          ))}
        </div>
      )}
    </AdminGate>
  );
};

// ---------------- Analytics ----------------
const RankList = ({ items, empty, max }: { items: RankItem[]; empty: string; max?: number }) => {
  const shown = max ? items.slice(0, max) : items;
  if (!shown.length) return <p className="hint">{empty}</p>;
  const top = shown[0].count || 1;
  return (
    <>
      {shown.map((it) => (
        <div key={it.label} className="rank">
          <div className="rank-top"><span className="ell">{it.label}</span><b>{it.count}</b></div>
          <div className="rank-bar"><i style={{ width: `${Math.max(4, Math.round((it.count / top) * 100))}%` }} /></div>
        </div>
      ))}
    </>
  );
};
export const AdminAnalytics = () => {
  const [data, setData] = useState<Analytics | null>(null);
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setBusy(true);
    getAnalytics().then((d) => { setData(d); setErr(false); }).catch(() => setErr(true)).finally(() => setBusy(false));
  }, []);
  useEffect(load, [load]);
  useLiveReload(() => [allBusinesses(), allUsers(), allAppointments()], load);
  return (
    <AdminGate>
      <Header icon="insights" title="Analytics" sub="Visão geral do AgendMy" />
      {err && !data ? <div className="empty"><MI n="error-outline" size={48} color="var(--error)" /><p>Não foi possível carregar os dados.</p><button className="btn" onClick={load}>Tentar de novo</button></div> :
        !data ? <Spinner text="Calculando..." /> : (
          <div style={{ padding: '4px 16px 24px' }}>
            <h3 className="sub-h">Resumo</h3>
            <div className="adm-grid">
              {[
                ['store', 'Estabelecimentos', data.businesses.total, `${plural(data.businesses.active, 'ativo')} - ${plural(data.businesses.inactive, 'inativo')}`],
                ['people', 'Usuários', data.users.total, `${plural(data.users.clients, 'cliente')} - ${plural(data.users.owners, 'dono')}`],
                ['event', 'Agendamentos', data.appointments.total, `${data.appointments.newLast30} nos últimos 30 dias`],
                ['person-add', 'Novos usuários (30d)', data.users.newLast30, `${plural(data.businesses.newLast30, 'novo estabelecimento', 'novos estabelecimentos')}`],
              ].map(([ic, l, v, s]) => (
                <div key={String(l)} className="adm-stat"><MI n={String(ic)} size={22} color="var(--primary)" /><b>{v}</b><span>{l}</span><small>{s}</small></div>
              ))}
            </div>
            <h3 className="sub-h">Agendamentos por status</h3>
            <div className="white-box">
              {[['Agendados', data.appointments.scheduled, 'var(--warning)'], ['Confirmados', data.appointments.confirmed, 'var(--primary)'], ['Concluídos', data.appointments.completed, 'var(--success)'], ['Cancelados', data.appointments.cancelled, 'var(--error)'], ['Não compareceu', data.appointments.noShow, 'var(--light-text)']].map(([l, v, c]) => (
                <div key={String(l)} className="rep-line"><span><i className="dot" style={{ background: String(c) }} />{l}</span><b>{v}</b></div>
              ))}
              <div className="rep-line" style={{ borderBottom: 0 }}><span><MI n="payments" size={18} color="var(--success)" /> Valor em serviços concluídos</span><b style={{ color: 'var(--success)' }}>{money(data.appointments.completedValue)}</b></div>
            </div>
            <h3 className="sub-h">Estabelecimentos por estado</h3>
            <div className="white-box"><RankList items={data.byState} empty="Nenhum estabelecimento com estado cadastrado." /></div>
            <h3 className="sub-h">Estabelecimentos por cidade</h3>
            <div className="white-box"><RankList items={data.byCity} empty="Nenhum estabelecimento com cidade cadastrada." max={15} /></div>
            <h3 className="sub-h">Estabelecimentos por categoria</h3>
            <div className="white-box"><RankList items={data.byCategory} empty="Nenhuma categoria encontrada." /></div>
            {data.withoutCity.length ? (
              <>
                <h3 className="sub-h">Sem cidade cadastrada ({data.withoutCity.length})</h3>
                <div className="white-box">
                  <p className="hint" style={{ marginBottom: 6 }}>Estes estabelecimentos não aparecem nos rankings por região. O dono precisa preencher o CEP em Configurações do Negócio.</p>
                  {data.withoutCity.map((n, i) => <div key={i} style={{ fontSize: 14 }}>- {n}</div>)}
                </div>
              </>
            ) : null}
            <p className="sub-note">Atualizado em {fdt(data.generatedAt)}. <button className="link-btn" disabled={busy} onClick={load}>{busy ? 'Atualizando…' : 'Atualizar'}</button></p>
          </div>
        )}
    </AdminGate>
  );
};

// ---------------- Avaliacoes ----------------
type RF = 'pending' | 'approved' | 'rejected' | 'all';
const RST: Record<string, [string, string]> = { pending: ['Pendente', 'var(--warning)'], approved: ['Aprovada', 'var(--success)'], rejected: ['Fora do ar', 'var(--error)'] };
const stars = (v: number) => {
  const n = Math.max(0, Math.min(5, Math.round(v)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
};
export const AdminReviews = () => {
  const [list, setList] = useState<AdminReview[] | null>(null);
  const [err, setErr] = useState(false);
  // aberto pela ficha de um estabelecimento: mostra todas as avaliacoes so dele
  const [params, setParams] = useSearchParams();
  const only = params.get('loja');
  const [f, setF] = useState<RF>(only ? 'all' : 'pending');
  const [star, setStar] = useState(0);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => {
    getAllReviews().then((l) => { setList(l); setErr(false); }).catch(() => { setErr(true); setList((l) => l || []); });
  }, []);
  useEffect(load, [load]);
  useLiveReload(() => [allReviews(), allBusinesses()], load);
  const setStatus = async (r: AdminReview, status: 'approved' | 'rejected') => {
    if (!window.confirm(status === 'approved'
      ? `Colocar no ar a avaliação de ${r.userName} em "${r.businessName}"? As estrelas dela entram na nota.`
      : `Tirar a avaliação de ${r.userName} de "${r.businessName}"? Ela some da página e as estrelas dela saem da nota. Você pode colocar de volta depois.`)) return;
    setBusy(r.path);
    try {
      if (!r.isLegacy && r.businessId) {
        await updateDoc(doc(db, 'businesses', r.businessId, 'reviews', r.id), { status });
      } else {
        await updateDoc(doc(db, r.path), { status, updatedAt: serverTimestamp() });
      }
      setList((l) => (l || []).map((x) => (x.path === r.path ? { ...x, status } : x)));
    } catch {
      toast('Não foi possível atualizar a avaliação.');
    } finally {
      setBusy(null);
    }
  };
  const all = (list || []).filter((r) => !only || r.businessId === only);
  const n = (k: RF) => (k === 'all' ? all.length : all.filter((r) => r.status === k).length);
  const t = normalizeText(q);
  const shown = all.filter((r) => (f === 'all' || r.status === f) && (!star || Math.round(r.rating) === star) && (!t || normalizeText(`${r.businessName} ${r.userName} ${r.comment}`).includes(t)));
  const FL: [RF, string][] = [['pending', 'Pendentes'], ['approved', 'Aprovadas'], ['rejected', 'Fora do ar'], ['all', 'Todas']];
  return (
    <AdminGate>
      <Header icon="star-rate" title="Avaliações" sub={`${all.length} no total - ${plural(n('pending'), 'pendente')}`} />
      <div className="fchips wrap">{FL.map(([k, l]) => <button key={k} className={`fchip${f === k ? ' active' : ''}`} onClick={() => setF(k)}>{l} ({n(k)})</button>)}</div>
      <div className="fchips">{[0, 5, 4, 3, 2, 1].map((s) => <button key={s} className={`fchip${star === s ? ' active' : ''}`} onClick={() => setStar(s)}>{s ? `${s} ★` : 'Todas as notas'}</button>)}</div>
      {only ? <div className="notice">Só as avaliações de {all[0]?.businessName || 'um estabelecimento'}. <button className="link-btn" onClick={() => setParams({}, { replace: true })}>Ver de todos</button></div> : null}
      <SearchBox value={q} onChange={setQ} placeholder="Buscar estabelecimento, cliente ou comentário" />
      {list === null ? <Spinner text="Carregando avaliações..." /> : err ? (
        <div className="empty"><MI n="error-outline" size={48} color="var(--error)" /><p>Não foi possível carregar as avaliações.</p><button className="btn" onClick={load}>Tentar de novo</button></div>
      ) : (
        <div style={{ padding: '0 16px 24px' }}>
          {!shown.length ? <p className="empty-text">Nenhuma avaliação encontrada.</p> : shown.map((r) => {
            const st = RST[r.status];
            return (
              <div key={r.path} className="adm-card">
                <div className="adm-top"><b className="ell">{r.businessName}</b><span className="badge" style={{ background: st[1] }}>{st[0]}</span></div>
                <span style={{ color: '#FFC107', fontSize: 16, letterSpacing: 1 }}>{stars(r.rating)}</span>
                <small>por {r.userName} - {r.date ? r.date.toLocaleDateString('pt-BR') : 'sem data'}{r.isLegacy ? ' (formato antigo)' : ''}</small>
                {r.professionalName ? <small>Profissional: {r.professionalName}{r.professionalRating ? ` ★ ${r.professionalRating.toFixed(1)}` : ''}</small> : null}
                <p style={{ fontSize: 14, marginTop: 6 }}>{r.comment || 'Sem comentário.'}</p>
                {r.hasResponse ? <small style={{ color: 'var(--success)', fontWeight: 600 }}>O estabelecimento já respondeu</small> : null}
                <div className="ag-actions">
                  {busy === r.path ? <Spinner /> : (
                    <>
                      {r.status !== 'approved' ? <button className="abtn ok" onClick={() => setStatus(r, 'approved')}><MI n="check" size={16} /> {r.status === 'rejected' ? 'Colocar de volta' : 'Aprovar'}</button> : null}
                      {r.status !== 'rejected' ? <button className="abtn danger" onClick={() => setStatus(r, 'rejected')}><MI n="close" size={16} /> {r.status === 'approved' ? 'Tirar avaliação' : 'Rejeitar'}</button> : null}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AdminGate>
  );
};

// ---------------- Categorias ----------------
const ICONS = ['content-cut', 'storefront', 'spa', 'pets', 'brush', 'fitness-center', 'healing', 'accessibility', 'colorize', 'face', 'child-care', 'school', 'music-note', 'photo-camera', 'directions-car', 'local-car-wash', 'local-laundry-service', 'restaurant', 'build', 'local-hospital', 'local-florist', 'local-mall', 'hotel', 'work', 'event', 'favorite', 'star', 'category'];
export const AdminCategories = () => {
  const [cats, setCats] = useState<Category[] | null>(null);
  const [fromDb, setFromDb] = useState(false);
  const [counts, setCounts] = useState<Map<string, number>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<{ id?: string; name: string; icon: string; request?: AreaRequest } | null>(null);
  const { user } = useAuth();
  const requests = useAreaRequests();
  const subRequests = useSubRequests();
  const [subsOf, setSubsOf] = useState<string | null>(null);
  const subsCat = (cats || []).find((c) => c.id === subsOf);
  const [fit, setFit] = useState<{ request: AreaRequest; category: string } | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => watchAllCategories((l, db0) => { setCats(l); setFromDb(db0); }), []);
  const loadCounts = useCallback(() => {
    getAllBusinesses().then((l) => {
      const m = new Map<string, number>();
      l.forEach((b) => b.category && m.set(b.category, (m.get(b.category) || 0) + 1));
      setCounts(m);
    }).catch(() => undefined);
  }, []);
  useEffect(loadCounts, [loadCounts]);
  useLiveReload(() => [allBusinesses()], loadCounts);
  const list = cats || [];
  const act = async (id: string, fn: () => Promise<unknown>, msg: string) => {
    setBusy(id);
    try {
      await fn();
    } catch {
      toast(msg);
    } finally {
      setBusy(null);
    }
  };
  const toggle = (c: Category) => {
    const n = counts.get(c.id) || 0;
    if (c.active && n > 0 && !window.confirm(`"${c.name}" tem ${plural(n, 'estabelecimento')}. Quem já usa continua com essa categoria, mas ela some dos filtros e do cadastro. Deseja desativar?`)) return;
    act(c.id, () => setCategoryActive(fromDb, c.id, !c.active), 'Não foi possível alterar a categoria.');
  };
  const answer = async (r: AreaRequest, c: Pick<Category, 'id' | 'name'> | null) => {
    if (!user) return;
    setBusy(r.key);
    try {
      const notWarned = await answerAreaRequest(r, c, user.uid);
      const done = c ? `Pronto! Agora em "${c.name}".` : 'Pedido recusado.';
      toast(notWarned ? `${done} A mensagem não chegou para ${plural(notWarned, 'dono')}.` : done);
    } catch {
      toast('Não foi possível responder ao pedido. Tente de novo.');
    } finally {
      setBusy(null);
    }
  };
  const refuse = (r: AreaRequest) => {
    if (!window.confirm(`Recusar a área "${r.area}"? Ela deixa de aparecer para os clientes, e o dono recebe uma mensagem pedindo para escolher uma categoria da lista. O estabelecimento continua no ar.`)) return;
    answer(r, null);
  };
  const saveFit = async () => {
    const c = list.find((x) => x.id === fit?.category);
    if (!fit || !c) return toast('Escolha a categoria.');
    setFit(null);
    await answer(fit.request, c);
  };
  const save = async () => {
    if (!form) return;
    if (!form.name.trim()) return toast('Informe o nome da categoria.');
    if (form.request && list.some((c) => normalizeText(c.name) === normalizeText(form.name))) return toast('Essa categoria já existe. Use "Encaixar em uma que já existe".');
    setSaving(true);
    try {
      const saved = await saveCategory(list, fromDb, form);
      setForm(null);
      if (form.request) await answer(form.request, saved);
    } catch {
      toast('Não foi possível salvar a categoria.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <AdminGate>
      <Header icon="category" title="Categorias" sub={`${list.filter((c) => c.active).length} ativas de ${list.length}`} />
      {cats === null ? <Spinner /> : (
        <div style={{ padding: '12px 16px 24px' }}>
          {!fromDb ? <div className="notice" style={{ margin: '0 0 12px' }}><MI n="info-outline" size={18} color="var(--warning)" /> As categorias ainda são as que vêm com o app. Na primeira alteração, elas serão copiadas para o banco automaticamente e passam a ser controladas por aqui.</div> : null}
          {requests.length ? (
            <section aria-label="Pedidos de categoria" style={{ marginBottom: 20 }}>
              <h3 className="sub-h">Pedidos de categoria ({requests.length})</h3>
              {requests.map((r) => (
                <div key={r.key} className="adm-card">
                  <b>{r.area}</b>
                  <small>{r.businesses.length === 1 ? '1 estabelecimento pediu' : `${r.businesses.length} estabelecimentos pediram`}</small>
                  {r.businesses.map((b) => <small key={b.id} className="det">{[b.name, [b.city, b.state].filter(Boolean).join(' - ')].filter(Boolean).join(', ')}</small>)}
                  {busy === r.key ? <Spinner /> : (
                    <div className="req-actions">
                      <button className="btn small" onClick={() => setForm({ name: r.area, icon: 'category', request: r })}>Criar categoria</button>
                      <button className="btn small ghost" onClick={() => setFit({ request: r, category: '' })}>Encaixar em uma que já existe</button>
                      <button className="btn small ghost" onClick={() => refuse(r)}>Recusar</button>
                    </div>
                  )}
                </div>
              ))}
              <p className="sub-note" style={{ marginTop: 4 }}>Enquanto você não responde, eles aparecem para os clientes em "Outros".</p>
            </section>
          ) : null}
          <SubRequests categories={list} fromDb={fromDb} requests={subRequests} />
          <button className="btn" style={{ width: '100%', marginBottom: 12, gap: 6 }} onClick={() => setForm({ name: '', icon: 'category' })}><MI n="add" size={20} /> Nova categoria</button>
          {list.map((c, i) => (
            <div key={c.id} className="adm-card row">
              <span className="adm-ic"><MI n={c.icon || 'category'} size={22} color="var(--primary)" /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b className="ell">{c.name}</b>
                <small>{plural(counts.get(c.id) || 0, 'estabelecimento')} - código: {c.id}</small>
                <small style={{ color: c.active ? 'var(--success)' : 'var(--light-text)', fontWeight: 600 }}>{c.active ? 'Ativa' : 'Desativada'}</small>
                {c.id !== OTHER_ID ? <button className="link-btn" style={{ fontSize: 13, marginTop: 4 }} onClick={() => setSubsOf(c.id)}>Subcategorias ({activeSubs(c).length})</button> : null}
              </div>
              {busy === c.id ? <Spinner /> : (
                <>
                  <div className="adm-move">
                    <button aria-label="Subir" disabled={i === 0} onClick={() => act(c.id, () => moveCategory(list, fromDb, c.id, 'up'), 'Não foi possível mudar a ordem.')}><MI n="keyboard-arrow-up" size={24} /></button>
                    <button aria-label="Descer" disabled={i === list.length - 1} onClick={() => act(c.id, () => moveCategory(list, fromDb, c.id, 'down'), 'Não foi possível mudar a ordem.')}><MI n="keyboard-arrow-down" size={24} /></button>
                  </div>
                  <button aria-label="Editar" onClick={() => setForm({ id: c.id, name: c.name, icon: c.icon || 'category' })}><MI n="edit" size={20} color="var(--action)" /></button>
                  <button className="switch" role="switch" aria-checked={c.active} aria-label={`Ativar ${c.name}`} onClick={() => toggle(c)} />
                </>
              )}
            </div>
          ))}
          <p className="sub-note">Categorias desativadas somem dos filtros e do cadastro de negócios, mas os estabelecimentos que já usam continuam com ela. As mudanças aparecem nos celulares na hora.</p>
        </div>
      )}
      {subsCat ? <SubsSheet category={subsCat} fromDb={fromDb} onClose={() => setSubsOf(null)} /> : null}
      {fit ? (
        <Sheet onClose={() => setFit(null)} label="Encaixar o pedido">
          <h2>Encaixar "{fit.request.area}"</h2>
          <label className="field"><span>Categoria</span>
            <select className="field-select" value={fit.category} onChange={(e) => setFit({ ...fit, category: e.target.value })}>
              <option value="">Escolha</option>
              {list.filter((c) => c.active && c.id !== OTHER_ID).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <p className="hint">O estabelecimento muda para essa categoria na hora, e o dono recebe uma mensagem.</p>
          <div className="actions">
            <button className="btn ghost" onClick={() => setFit(null)}>Cancelar</button>
            <button className="btn" onClick={saveFit}>Encaixar</button>
          </div>
        </Sheet>
      ) : null}
      {form ? (
        <Sheet onClose={() => !saving && setForm(null)} label="Categoria">
          <h2>{form.id ? 'Editar categoria' : 'Nova categoria'}</h2>
          <label className="field"><span>Nome</span><input value={form.name} maxLength={40} placeholder="Ex.: Sobrancelhas" onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <span className="field-label">Ícone</span>
          <div className="icon-grid">
            {ICONS.map((ic) => <button key={ic} className={form.icon === ic ? 'on' : ''} aria-label={ic} onClick={() => setForm({ ...form, icon: ic })}><MI n={ic} size={22} /></button>)}
          </div>
          <div className="actions">
            <button className="btn ghost" disabled={saving} onClick={() => setForm(null)}>Cancelar</button>
            <button className="btn" disabled={saving} onClick={save}>{saving ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </Sheet>
      ) : null}
    </AdminGate>
  );
};

// ---------------- Selo AgendMy recomenda ----------------
const MODES: [SealMode, string][] = [['auto', 'Automático'], ['on', 'Dar selo'], ['off', 'Tirar selo']];
type SF = 'sealed' | 'qualifies' | 'all';
export const AdminSeals = () => {
  const [rows, setRows] = useState<SealRow[] | null>(null);
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [f, setF] = useState<SF>('sealed');
  const [q, setQ] = useState('');
  useEffect(() => {
    loadSealRows()
      .then(async (l) => {
        setRows(l);
        const n = await syncSeals(l);
        if (n) toast(`Selo e agendamentos atualizados em ${plural(n, 'estabelecimento')}.`);
      })
      .catch(() => { setErr(true); setRows([]); });
  }, []);
  useLiveReload(() => [allBusinesses(), allAppointments(), allReviews()], () => {
    loadSealRows().then((l) => { setRows(l); setErr(false); }).catch(() => undefined);
  });
  const change = async (r: SealRow, mode: SealMode) => {
    if (mode === r.mode) return;
    setBusy(r.b.id);
    try {
      const sealed = await setSealMode(r, mode);
      setRows((l) => (l || []).map((x) => (x.b.id === r.b.id ? { ...x, mode, sealed, b: { ...x.b, raw: { ...x.b.raw, recommended: sealed, recommendedMode: mode } } } : x)));
    } catch {
      toast('Não foi possível alterar o selo.');
    } finally {
      setBusy(null);
    }
  };
  const all = rows || [];
  const t = normalizeText(q);
  const shown = all.filter((r) => (f === 'sealed' ? r.sealed : f === 'qualifies' ? r.qualifies : true) && (!t || normalizeText(`${r.b.name} ${r.b.city || ''}`).includes(t)));
  const ok = (c: boolean) => (c ? 'ok' : '');
  return (
    <AdminGate>
      <Header icon="verified" title="Selo AgendMy" sub={`${all.filter((r) => r.sealed).length} com selo - ${all.filter((r) => r.qualifies).length} atingem a regra`} />
      <SearchBox value={q} onChange={setQ} placeholder="Buscar por nome ou cidade" />
      <div className="fchips">
        {([['sealed', 'Com selo'], ['qualifies', 'Atingem a regra'], ['all', 'Todos']] as [SF, string][]).map(([k, l]) => (
          <button key={k} className={`fchip${f === k ? ' active' : ''}`} onClick={() => setF(k)}>{l}</button>
        ))}
      </div>
      {rows === null ? <Spinner text="Calculando..." /> : (
        <div style={{ padding: '8px 16px 24px' }}>
          {err ? <div className="notice" style={{ margin: '0 0 12px' }}><MI n="info-outline" size={18} color="var(--warning)" /> Não foi possível ler agendamentos e avaliações para calcular o selo.</div> : null}
          {!shown.length ? <p className="empty-text">Nenhum estabelecimento aqui.</p> : shown.map((r) => (
            <div key={r.b.id} className="adm-card">
              <div className="adm-top" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <b className="ell" style={{ flex: 1, minWidth: 0 }}>{r.b.name || 'Sem nome'}</b>
                {r.sealed ? <Seal /> : null}
              </div>
              <small className="ell">{[r.b.city, r.b.state].filter(Boolean).join(' - ') || 'Sem cidade'}</small>
              <div className="seal-metrics">
                <span className={ok(r.rating >= SEAL_RULES.minRating)}>★ {r.rating ? r.rating.toFixed(1).replace('.', ',') : '-'}</span>
                <span className={ok(r.reviews >= SEAL_RULES.minReviews)}>{reviewsText(r.reviews)}</span>
                <span className={ok(r.appointments >= SEAL_RULES.minAppointments)}>{r.appointments} agendamentos</span>
                <span className={ok(r.paidUp)}>{r.payLabel}</span>
              </div>
              <small>{r.mode === 'auto' ? (r.qualifies ? 'Selo automático: atinge a regra' : 'Sem selo: não atinge a regra') : r.mode === 'on' ? 'Selo dado por você' : 'Selo tirado por você'}</small>
              <div className="seal-modes">
                {MODES.map(([m, l]) => (
                  <button key={m} className={r.mode === m ? 'on' : ''} disabled={busy === r.b.id} onClick={() => change(r, m)}>{l}</button>
                ))}
              </div>
            </div>
          ))}
          <p className="sub-note">Regra do selo: nota média de {SEAL_RULES.minRating.toString().replace('.', ',')} ou mais, mais de 50 agendamentos (sem contar cancelados, recusados, faltas e pendentes), {SEAL_RULES.minReviews} ou mais avaliações aprovadas e pagamento em dia (ativo, isento ou no teste grátis). Em "Automático" o selo entra e sai conforme a regra; "Dar selo" e "Tirar selo" valem até você voltar para Automático. A regra é recalculada toda vez que esta tela é aberta.</p>
        </div>
      )}
    </AdminGate>
  );
};

// ---------------- Propagandas (carrossel da tela inicial) ----------------
type LinkKind = 'none' | 'biz' | 'cat' | 'url';
interface BannerForm { id?: string; imageUrl: string; title: string; kind: LinkKind; biz: string; cat: string; url: string }
const linkKind = (l: string): LinkKind => (l.startsWith('/e/') ? 'biz' : l.startsWith('cat:') ? 'cat' : /^https?:\/\//i.test(l) ? 'url' : 'none');
export const AdminBanners = () => {
  const [list, setList] = useState<Banner[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [bizs, setBizs] = useState<AdminBiz[]>([]);
  const [cats, setCats] = useState<Category[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState<BannerForm | null>(null);
  useEffect(() => watchAllCategories((l) => setCats(l.filter((c) => c.active))), []);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => watchBanners((l) => { setList(l); setFailed(false); }, () => { setList([]); setFailed(true); }), []);
  const loadBizs = useCallback(() => {
    getAllBusinesses().then((l) => setBizs(l.filter((b) => b.active))).catch(() => undefined);
  }, []);
  useEffect(loadBizs, [loadBizs]);
  useLiveReload(() => [allBusinesses()], loadBizs);
  const all = list || [];
  const bizName = (l: string) => bizs.find((b) => `/e/${b.id}` === l)?.name;
  const linkText = (l: string) => {
    const k = linkKind(l);
    if (k === 'biz') return `Abre: ${bizName(l) || 'estabelecimento'}`;
    if (k === 'cat') return `Abre a categoria: ${cats.find((c) => c.id === l.slice(4))?.name || l.slice(4)}`;
    if (k === 'url') return `Abre: ${l}`;
    return 'Sem link';
  };
  const act = async (id: string, fn: () => Promise<unknown>, msg: string) => {
    setBusy(id);
    try {
      await fn();
    } catch {
      toast(msg);
    } finally {
      setBusy(null);
    }
  };
  const openNew = () => setForm({ imageUrl: '', title: '', kind: 'none', biz: '', cat: '', url: '' });
  const openEdit = (b: Banner) => {
    const k = linkKind(b.link);
    setForm({ id: b.id, imageUrl: b.imageUrl, title: b.title, kind: k, biz: k === 'biz' ? b.link.slice(3) : '', cat: k === 'cat' ? b.link.slice(4) : '', url: k === 'url' ? b.link : '' });
  };
  const chooseImage = async () => {
    if (!form) return;
    const f = await pickFile('image/*');
    if (!f) return;
    setUploading(true);
    try {
      const url = await prepareBannerImage(f);
      setForm((cur) => (cur ? { ...cur, imageUrl: url } : cur));
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : 'Não foi possível enviar a imagem.');
    } finally {
      setUploading(false);
    }
  };
  const save = async () => {
    if (!form) return;
    if (!form.imageUrl) return toast('Escolha a imagem da propaganda.');
    let link = '';
    if (form.kind === 'biz') {
      if (!form.biz) return toast('Escolha o estabelecimento.');
      link = `/e/${form.biz}`;
    } else if (form.kind === 'cat') {
      if (!form.cat) return toast('Escolha a categoria.');
      link = `cat:${form.cat}`;
    } else if (form.kind === 'url') {
      link = form.url.trim();
      if (link && !/^https?:\/\//i.test(link)) link = `https://${link}`;
      if (!/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(link)) return toast('Informe um link válido, ex: https://site.com.br');
    }
    setSaving(true);
    try {
      await saveBanner(all, { id: form.id, imageUrl: form.imageUrl, title: form.title, link });
      setForm(null);
    } catch {
      toast('Não foi possível salvar a propaganda.');
    } finally {
      setSaving(false);
    }
  };
  const remove = (b: Banner) => {
    if (!window.confirm(`Excluir a propaganda${b.title ? ` "${b.title}"` : ''}? Isso não pode ser desfeito.`)) return;
    act(b.id, () => deleteBanner(b.id), 'Não foi possível excluir a propaganda.');
  };
  const activeCount = all.filter((b) => b.active).length;
  return (
    <AdminGate>
      <Header icon="view-carousel" title="Propagandas" sub={`${activeCount} no ar de ${all.length}`} />
      {list === null ? <Spinner /> : (
        <div style={{ padding: '12px 16px 24px' }}>
          {failed ? <div className="notice" style={{ margin: '0 0 12px' }}><MI n="info-outline" size={18} color="var(--warning)" /> Não foi possível ler as propagandas. Confira se as regras do banco (firestore.rules) com a coleção "banners" já foram publicadas.</div> : null}
          <button className="btn" style={{ width: '100%', marginBottom: 12, gap: 6 }} onClick={openNew}><MI n="add" size={20} /> Nova propaganda</button>
          {!all.length ? <p className="empty-text">Nenhuma propaganda cadastrada. Enquanto não houver nenhuma no ar, o carrossel não aparece na tela inicial.</p> : null}
          {all.map((b, i) => (
            <div key={b.id} className="adm-card row">
              <span className="banner-thumb"><Img src={b.imageUrl} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b className="ell">{b.title || 'Sem título'}</b>
                <small className="ell">{linkText(b.link)}</small>
                <small style={{ color: b.active ? 'var(--success)' : 'var(--light-text)', fontWeight: 600 }}>{b.active ? 'No ar' : 'Pausada'}</small>
              </div>
              {busy === b.id ? <Spinner /> : (
                <>
                  <div className="adm-move">
                    <button aria-label="Subir" disabled={i === 0} onClick={() => act(b.id, () => moveBanner(all, b.id, 'up'), 'Não foi possível mudar a ordem.')}><MI n="keyboard-arrow-up" size={24} /></button>
                    <button aria-label="Descer" disabled={i === all.length - 1} onClick={() => act(b.id, () => moveBanner(all, b.id, 'down'), 'Não foi possível mudar a ordem.')}><MI n="keyboard-arrow-down" size={24} /></button>
                  </div>
                  <button aria-label="Editar" onClick={() => openEdit(b)}><MI n="edit" size={20} color="var(--action)" /></button>
                  <button aria-label="Excluir" onClick={() => remove(b)}><MI n="delete-outline" size={20} color="var(--error)" /></button>
                  <button className="switch" role="switch" aria-checked={b.active} aria-label="No ar" onClick={() => act(b.id, () => setBannerActive(b.id, !b.active), 'Não foi possível alterar a propaganda.')} />
                </>
              )}
            </div>
          ))}
          <p className="sub-note">As propagandas passam sozinhas no topo da tela inicial (logo abaixo da busca), na ordem acima, a cada 4 segundos. O formato é uma faixa deitada, com a largura o dobro da altura (ex: 1200 x 600). Arte em outro formato é cortada no centro: confira na prévia antes de salvar. As mudanças aparecem para os clientes na hora.</p>
        </div>
      )}
      {form ? (
        <Sheet onClose={() => !saving && !uploading && setForm(null)} label="Propaganda">
          <h2>{form.id ? 'Editar propaganda' : 'Nova propaganda'}</h2>
          <button className="banner-preview" onClick={chooseImage} disabled={uploading} aria-label="Escolher imagem">
            {uploading ? <Spinner text="Preparando imagem..." /> : form.imageUrl ? <Img src={form.imageUrl} /> : <span style={{ display: 'grid', placeItems: 'center', gap: 4 }}><MI n="add-photo-alternate" size={36} /> Escolher imagem</span>}
          </button>
          {form.imageUrl && !uploading ? <button className="link-btn" style={{ marginBottom: 12 }} onClick={chooseImage}>Trocar imagem</button> : null}
          <label className="field"><span>Título (opcional, aparece sobre a imagem)</span><input value={form.title} maxLength={60} placeholder="Ex.: 20% off no corte" onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <span className="field-label">Ao tocar, abrir</span>
          <div className="fchips" style={{ padding: '6px 0 12px' }}>
            {([['none', 'Nada'], ['cat', 'Categoria'], ['biz', 'Estabelecimento'], ['url', 'Link externo']] as [LinkKind, string][]).map(([k, l]) => (
              <button key={k} className={`fchip${form.kind === k ? ' active' : ''}`} onClick={() => setForm({ ...form, kind: k })}>{l}</button>
            ))}
          </div>
          {form.kind === 'biz' ? (
            <label className="field"><span>Estabelecimento</span>
              <select className="field-select" value={form.biz} onChange={(e) => setForm({ ...form, biz: e.target.value })}>
                <option value="">Escolha...</option>
                {bizs.map((b) => <option key={b.id} value={b.id}>{b.name}{b.city ? ` - ${b.city}` : ''}</option>)}
              </select>
            </label>
          ) : null}
          {form.kind === 'cat' ? (
            <label className="field"><span>Categoria (ex: a área pet)</span>
              <select className="field-select" value={form.cat} onChange={(e) => setForm({ ...form, cat: e.target.value })}>
                <option value="">Escolha...</option>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          ) : null}
          {form.kind === 'url' ? (
            <label className="field"><span>Link</span><input type="url" inputMode="url" value={form.url} placeholder="https://site.com.br" onChange={(e) => setForm({ ...form, url: e.target.value })} /></label>
          ) : null}
          <div className="actions">
            <button className="btn ghost" disabled={saving || uploading} onClick={() => setForm(null)}>Cancelar</button>
            <button className="btn" disabled={saving || uploading} onClick={save}>{saving ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </Sheet>
      ) : null}
    </AdminGate>
  );
};

// ---------------- Comunicados ----------------
const AUD: [Audience, string][] = [['all', 'Todos'], ['client', 'Clientes'], ['owner', 'Donos'], ['professional', 'Profissionais']];
const audLabel = (a: Audience) => AUD.find(([k]) => k === a)?.[1] || 'Todos';
const annStatus = (a: AdminAnn): [string, string] => {
  if (a.status === 'sent') return [`Enviado: ${a.successCount ?? 0} de ${plural(a.tokens ?? 0, 'aparelho')}`, 'var(--success)'];
  if (a.status === 'error') return [`Erro: ${a.errorMessage || 'desconhecido'}`, 'var(--error)'];
  if (a.status === 'sending') return ['Enviando...', 'var(--warning)'];
  const stuck = a.createdAt ? Date.now() - a.createdAt.getTime() > 3 * 60e3 : false;
  return stuck ? ['Na fila há muito tempo: a função de envio foi publicada?', 'var(--error)'] : ['Na fila', 'var(--warning)'];
};
export const AdminNotices = () => {
  const { user } = useAuth();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [aud, setAud] = useState<Audience>('all');
  const [sending, setSending] = useState(false);
  const [hist, setHist] = useState<AdminAnn[] | null>(null);
  const [devices, setDevices] = useState<number | null>(null);
  useEffect(() => watchAnnouncements(setHist), []);
  useEffect(() => {
    countDevices().then(setDevices);
  }, []);
  const can = !!title.trim() && !!body.trim() && !sending;
  const send = async () => {
    if (!can) return;
    if (!window.confirm(`Enviar "${title.trim()}" para: ${audLabel(aud)}?\n\nIsso dispara uma notificação no celular das pessoas e não pode ser desfeito.`)) return;
    setSending(true);
    try {
      await sendAnnouncement(title, body, aud, user?.uid || '');
      setTitle('');
      setBody('');
      setAud('all');
      toast('Comunicado na fila de envio.');
    } catch {
      toast('Não foi possível colocar o comunicado na fila.');
    } finally {
      setSending(false);
    }
  };
  return (
    <AdminGate>
      <Header icon="campaign" title="Comunicados" sub={devices === null ? 'Contando aparelhos...' : `${plural(devices, 'aparelho')} com notificação registrada`} />
      <div style={{ padding: '12px 16px 24px' }}>
        <div className="white-box">
          <label className="field"><span>Título ({title.length}/50)</span><input value={title} maxLength={50} placeholder="Ex.: Novidade no AgendMy" onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="field"><span>Mensagem ({body.length}/2000)</span><textarea rows={5} value={body} maxLength={2000} placeholder="Escreva a mensagem que vai aparecer na notificação" onChange={(e) => setBody(e.target.value)} /></label>
          <span className="field-label">Para quem</span>
          <div className="fchips" style={{ padding: '6px 0 12px' }}>{AUD.map(([k, l]) => <button key={k} className={`fchip${aud === k ? ' active' : ''}`} onClick={() => setAud(k)}>{l}</button>)}</div>
          {title.trim() || body.trim() ? (
            <div className="notif-preview">
              <MI n="notifications" size={18} color="var(--primary)" />
              <div><b>{title.trim() || 'Título'}</b><p>{body.trim() || 'Mensagem'}</p></div>
            </div>
          ) : null}
          <button className="btn" style={{ width: '100%', gap: 6 }} disabled={!can} onClick={send}><MI n="send" size={18} /> {sending ? 'Enviando…' : 'Enviar comunicado'}</button>
        </div>
        <h3 className="sub-h">Histórico</h3>
        {hist === null ? <Spinner /> : !hist.length ? <p className="empty-text">Nenhum comunicado enviado ainda.</p> : hist.map((a) => {
          const [l, c] = annStatus(a);
          return (
            <div key={a.id} className="adm-card">
              <div className="adm-top"><b className="ell">{a.title}</b><small>{audLabel(a.audience)}</small></div>
              <p style={{ fontSize: 14, marginTop: 4, whiteSpace: 'pre-wrap' }}>{a.body}</p>
              <small>{fdt(a.createdAt)}</small>
              <small style={{ color: c, fontWeight: 600 }}>{l}</small>
            </div>
          );
        })}
      </div>
    </AdminGate>
  );
};
