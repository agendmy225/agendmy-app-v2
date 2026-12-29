// Agenda do estabelecimento (dono) e do profissional.
import { useEffect, useMemo, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth';
import type { AppointmentStatus, Professional, Service } from '../lib/types';
import { createWalkIn, isOverdue, overdueText, reopen, reschedule, setStatus, showsProEarnings, useStaffAppointments, useStaffContext, type StaffAppt } from '../lib/staff';
import { getService, watchServices } from '../lib/data';
import { policyOf } from '../lib/policy';
import { pctText } from '../lib/commission';
import { NoBusiness } from '../components/InviteCode';
import { finalPrice, friendlyError, longDate, money, MONTHS_FULL, PHONE_ERROR, plural, professionalsForService, sessionsOf, shortDate, splitPrice, validPhone, whatsappUrl } from '../lib/format';
import { parseDateKey, parseDurationMin, resolveDayWindow, toDateKey, todayKey } from '../lib/schedule';
import { Avatar, MI, Sheet, Spinner, toast } from '../components/ui';
import { SlotPicker } from '../components/SlotPicker';
import { extraFee, extraLabel } from '../lib/petTransport';
import { homeOffer } from '../lib/homeService';
import { TransportBox } from '../components/TransportBox';
import { PushCard } from '../components/PushCard';
import { normalizeText } from '../lib/cityLocation';

type Filter = 'overdue' | 'pending' | 'confirmed' | 'today' | 'upcoming' | 'completed' | 'cancelled' | 'all' | 'history';
const OWNER_FILTERS: [Filter, string][] = [
  ['pending', 'Aguardando confirmação'], ['confirmed', 'Confirmados'], ['upcoming', 'Próximos'], ['overdue', 'Finalizar o agendamento'], ['cancelled', 'Cancelados ou falta'], ['all', 'Todos'],
];
const PRO_FILTERS: [Filter, string][] = [['today', 'Hoje'], ['upcoming', 'Próximos'], ['pending', 'A confirmar'], ['overdue', 'A finalizar'], ['history', 'Histórico']];
const STATUS: Record<AppointmentStatus, { label: string; color: string }> = {
  scheduled: { label: 'Aguardando confirmação', color: 'var(--warning)' },
  confirmed: { label: 'Confirmado', color: 'var(--primary)' },
  completed: { label: 'Concluído', color: 'var(--success)' },
  cancelled: { label: 'Cancelado', color: 'var(--error)' },
  no_show: { label: 'Não compareceu', color: 'var(--light-text)' },
};
const LABEL: Record<AppointmentStatus, string> = {
  scheduled: 'A confirmar', confirmed: 'Confirmado', completed: 'Concluído', cancelled: 'Cancelado', no_show: 'Não veio',
};
const isOpen = (s: AppointmentStatus) => s === 'scheduled' || s === 'confirmed';
const k = (a: StaffAppt) => a.date + ' ' + a.time;
const fmt = (d: string) => parseDateKey(d).toLocaleDateString('pt-BR');
const WD3 = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const fmtW = (d: string) => `${WD3[parseDateKey(d).getDay()]}, ${fmt(d)}`;
const brl = (v: number) => `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;
const WD = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/** all: as sessoes do pacote que mudam juntas; undo: desfaz o que foi marcado por engano */
interface Action { appt: StaffAppt; status: AppointmentStatus; title: string; button: string; danger?: boolean; all?: StaffAppt[]; undo?: boolean }
const isWalkIn = (a: StaffAppt) => a.createdBy === 'owner' || a.createdBy === 'professional';
const startOf = (a: StaffAppt) => {
  const d = parseDateKey(a.date);
  const [h, m] = String(a.time || '0:0').split(':').map(Number);
  d.setHours(h || 0, m || 0, 0, 0);
  return d.getTime();
};

export const Panel = () => {
  const { profile, ready } = useAuth();
  const ctx = useStaffContext(profile);
  const isOwner = ctx.role === 'owner';
  const key = isOwner ? ctx.business?.id : profile?.professionalId;
  const { list, error } = useStaffAppointments(ctx.role, key);

  const [params] = useSearchParams();
  const startFilter = (): Filter => (params.get('filtro') === 'finalizar' ? 'overdue' : params.get('filtro') === 'marcados' ? 'upcoming' : isOwner ? 'pending' : 'today');
  const [filter, setFilter] = useState<Filter>(startFilter);
  const [bulk, setBulk] = useState(false);
  const [view, setView] = useState<'lista' | 'calendario'>('lista');
  const [search, setSearch] = useState('');
  const [proFilter, setProFilter] = useState(params.get('prof') || '');
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [move, setMove] = useState<StaffAppt | null>(null);
  const [walkIn, setWalkIn] = useState<string | null | false>(false);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selDay, setSelDay] = useState(todayKey());
  const today = todayKey();

  // re-renderiza a cada minuto para o atendimento passar sozinho para "Finalizar o agendamento"
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 60000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    setFilter(startFilter());
    setProFilter(params.get('prof') || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwner, params]);

  const all = useMemo(() => {
    let l = list || [];
    if (isOwner && proFilter) l = l.filter((a) => a.professionalId === proFilter);
    const q = normalizeText(search);
    if (q) l = l.filter((a) => normalizeText([a.clientName, a.serviceName, a.professionalName, a.clientPhone].join(' ')).includes(q));
    return l;
  }, [list, isOwner, proFilter, search]);

  const pick = (f: Filter, l: StaffAppt[]) => {
    switch (f) {
      case 'overdue': return l.filter((a) => isOverdue(a));
      case 'pending': return l.filter((a) => a.status === 'scheduled' && !isOverdue(a));
      case 'confirmed': return l.filter((a) => a.status === 'confirmed' && !isOverdue(a));
      case 'today': return l.filter((a) => a.date === today && a.status !== 'cancelled');
      case 'upcoming': return l.filter((a) => isOpen(a.status) && a.date >= today);
      case 'completed': return l.filter((a) => a.status === 'completed');
      case 'cancelled': return l.filter((a) => a.status === 'cancelled' || a.status === 'no_show');
      case 'history': return l.filter((a) => a.date < today || !isOpen(a.status));
      default: return l;
    }
  };
  const desc = (f: Filter) => f === 'completed' || f === 'cancelled' || f === 'history' || f === 'all';

  // dono: pacotes num card so (igual ao app)
  const groups = useMemo(() => {
    const sel = pick(filter, all);
    const map = new Map<string, StaffAppt[]>();
    sel.forEach((a) => {
      const g = a.packageId || a.id;
      map.set(g, [...(map.get(g) || []), a]);
    });
    const out = [...map.entries()].map(([id, items]) => ({ id, items: items.sort((x, y) => k(x).localeCompare(k(y))) }));
    out.sort((a, b) => (desc(filter) ? k(b.items[0]).localeCompare(k(a.items[0])) : k(a.items[0]).localeCompare(k(b.items[0]))));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, filter, today, tick]);

  // numero de cada sessao no pacote inteiro, igual ao que o cliente ve
  const sessions = useMemo(() => {
    const packs = new Map<string, StaffAppt[]>();
    (list || []).forEach((a) => { if (a.packageId) packs.set(a.packageId, [...(packs.get(a.packageId) || []), a]); });
    const out = new Map<string, { n: number; total: number; pack: StaffAppt[] }>();
    packs.forEach((items) => {
      const pack = [...items].sort((x, y) => k(x).localeCompare(k(y)));
      pack.forEach((a, i) => out.set(a.id, { n: i + 1, total: pack.length, pack }));
    });
    return out;
  }, [list]);

  const calPro: Professional | null = isOwner ? (ctx.professionals.find((p) => p.id === proFilter) || null) : ctx.professional;
  const proOf = (a: StaffAppt): Professional | null =>
    isOwner ? ctx.professionals.find((p) => p.id === a.professionalId) || null : ctx.professional;

  if (!ready) return <Spinner />;
  if (!profile) return <Navigate to="/entrar?volta=%2Fpainel" replace />;
  if (profile.userType !== 'owner' && profile.userType !== 'professional') return <Navigate to="/" replace />;
  if (ctx.loading) return <Spinner text="Carregando agendamentos..." />;
  if (!isOwner && (ctx.noAccess || ctx.proMissing || !ctx.business)) return <NoBusiness off={ctx.noAccess} />;
  if (!ctx.business) {
    return <div className="empty" style={{ paddingTop: 80 }}><p>Nenhum estabelecimento encontrado. Crie seu estabelecimento em Meu Negócio.</p></div>;
  }
  const business = ctx.business;
  // o dono sempre ve os valores; o profissional so se o dono deixar
  const showSums = isOwner || showsProEarnings(business);

  const runAction = async () => {
    if (!action) return;
    setBusy(true);
    try {
      if (action.undo) await reopen(action.appt.id);
      else await Promise.all((action.all || [action.appt]).map((a) => setStatus(a.id, action.status)));
      toast(action.undo ? `Voltou para Confirmado: ${action.appt.clientName}`
        : `${LABEL[action.status]}: ${action.appt.clientName}${action.all ? `, ${action.all.length} sessões` : ''}`);
      setAction(null);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const accept = isOwner ? 'Confirmar' : 'Aceitar';
  /** Pacote esperando resposta: um toque vale para todas as sessoes. */
  const acceptAll = (a: StaffAppt) => {
    const wait = (sessions.get(a.id)?.pack || []).filter((x) => x.status === 'scheduled' && !isOverdue(x));
    return wait.length < 2 ? null : (
      <button className="abtn ok" onClick={() => setAction({ appt: wait[0], all: wait, status: 'confirmed', title: `${accept} as ${wait.length} sessões?`, button: accept })}>{accept} as {wait.length} sessões</button>
    );
  };
  const undo = (a: StaffAppt) => (a.reviewed || (a.status === 'cancelled' && a.cancelledBy === 'client') ? null : (
    <div className="ag-actions">
      <button className="abtn" onClick={() => setAction({ appt: a, status: 'confirmed', undo: true, title: `Desfazer "${LABEL[a.status]}"?`, button: 'Desfazer' })}>Desfazer</button>
    </div>
  ));
  const actions = (a: StaffAppt) => !isOpen(a.status) ? undo(a) : (
    <div className="ag-actions">
      {a.status === 'scheduled' && !isOverdue(a) ? (
        <button className="abtn ok" onClick={() => setAction({ appt: a, status: 'confirmed', title: isOwner ? 'Confirmar agendamento?' : 'Aceitar agendamento?', button: accept })}>{accept}</button>
      ) : (
        <>
          {startOf(a) <= Date.now() ? <button className="abtn ok" onClick={() => setAction({ appt: a, status: 'completed', title: 'Marcar como concluído?', button: 'Concluir' })}>Concluir</button> : null}
          {startOf(a) <= Date.now() ? <button className="abtn" onClick={() => setAction({ appt: a, status: 'no_show', title: 'Cliente não compareceu?', button: 'Marcar falta' })}>Não veio</button> : null}
        </>
      )}
      {!isOwner ? acceptAll(a) : null}
      {a.date >= today && (isOwner || proOf(a)) ? <button className="abtn" onClick={() => setMove(a)}>Remarcar</button> : null}
      <button className="abtn danger" onClick={() => setAction({
        appt: a, status: 'cancelled', danger: true,
        title: a.status === 'scheduled' && isOwner ? 'Recusar agendamento?' : 'Cancelar agendamento?',
        button: a.status === 'scheduled' && isOwner ? 'Recusar' : 'Cancelar agendamento',
      })}>{a.status === 'scheduled' && isOwner ? 'Recusar' : 'Cancelar'}</button>
    </div>
  );

  /** Quem cancelou e a taxa que o dono definiu para cancelamento em cima da hora ou falta. */
  const policy = policyOf(business);
  const outcome = (a: StaffAppt) => {
    const fee = (rate: number) => `Taxa das suas regras: ${brl(a.price * rate)} (${pctText(rate)}%), a combinar com o cliente.`;
    if (a.status === 'no_show') return policy.noShow && !isWalkIn(a) && isOwner ? <div className="meta">{fee(policy.noShow)}</div> : null;
    if (a.status !== 'cancelled' || !a.cancelledBy) return null;
    if (a.cancelledBy !== 'client') return <div className="meta">Cancelado pelo estabelecimento</div>;
    const at = a.cancelledAt?.toDate?.().getTime();
    const late = !!at && startOf(a) - at < policy.hours * 3600000;
    return <div className="meta">Cancelado pelo cliente{late ? ', fora do prazo' : ''}.{isOwner && policy.fee && (late || !policy.hours) ? ` ${fee(policy.fee)}` : ''}</div>;
  };

  const phoneRow = (a: StaffAppt) => {
    if (!a.clientPhone) return null;
    const whats = whatsappUrl(a.clientPhone);
    return (
      <div className="ag-phone">
        <MI n="phone" />
        <a href={`tel:${a.clientPhone.replace(/[^\d+]/g, '')}`}>{a.clientPhone}</a>
        {whats ? <a href={whats} target="_blank" rel="noreferrer">WhatsApp</a> : null}
      </div>
    );
  };

  // card do dono (igual ao AppointmentManagementScreen)
  const ownerCard = (g: { id: string; items: StaffAppt[] }) => {
    const a = g.items[0];
    const info = sessions.get(a.id);
    const pkg = !!info && info.total > 1;
    const st = STATUS[a.status] || STATUS.scheduled;
    const ride = g.items.reduce((s, x) => s + extraFee(x), 0);
    const total = g.items.reduce((s, x) => s + (Number(x.price) || 0), 0) + ride;
    return (
      <div className="ag-card" key={g.id}>
        <div className="ag-top">
          <span className="ag-client">{a.clientName}</span>
          {pkg ? <span className="badge" style={{ background: 'var(--primary)' }}>Pacote: {g.items.length === info.total ? `${info.total} sessões` : g.items.length === 1 ? `sessão ${info.n} de ${info.total}` : `${g.items.length} de ${info.total} sessões`}</span>
            : <span className="badge" style={{ background: st.color }}>{st.label}</span>}
        </div>
        <div className="ag-line">{a.serviceName}{a.professionalName ? ` · com ${a.professionalName}` : ''}</div>
        {total ? <div className="ag-price">{brl(total)}{ride ? <span className="lt-in"> ({extraLabel(a)} {brl(ride)})</span> : null}</div> : null}
        {isWalkIn(a) ? <div className="meta">Encaixe</div> : null}
        {phoneRow(a)}
        <TransportBox appt={a} staff />
        {pkg && g.items.length > 1 && acceptAll(a) ? <div className="ag-actions">{acceptAll(a)}</div> : null}
        {g.items.map((s) => (
          <div className="ag-sess" key={s.id}>
            <div className="ag-sess-top">
              <MI n="event" />
              <span className="ag-date">{pkg ? `Sessão ${sessions.get(s.id)?.n}: ` : ''}{fmtW(s.date)} às {s.time}</span>
              {pkg ? <span style={{ fontSize: 12, fontWeight: 700, color: (STATUS[s.status] || st).color }}>{(STATUS[s.status] || st).label}</span> : null}
            </div>
            {outcome(s)}
            {actions(s)}
          </div>
        ))}
      </div>
    );
  };

  // card do profissional (igual ao ProfessionalAgendaScreen)
  const proCard = (a: StaffAppt, showDate: boolean) => {
    const st = STATUS[a.status] || STATUS.scheduled;
    return (
      <div className="ag-card flat" key={a.id}>
        <div className="ag-top" style={{ justifyContent: 'flex-start' }}>
          <span className="ag-time">{a.time}</span>
          <span style={{ flex: 1, fontSize: 13, color: 'var(--light-text)' }}>{showDate && a.date !== today ? fmtW(a.date) : `${parseDurationMin(a.duration)} min`}</span>
          <span className="badge" style={{ background: st.color }}>{st.label}</span>
        </div>
        <div style={{ fontSize: 16, fontWeight: 600, marginTop: 6 }}>{a.clientName}{isWalkIn(a) ? <span className="walkin">Encaixe</span> : null}</div>
        <div style={{ fontSize: 13, marginTop: 2 }}>{a.serviceName}{sessions.get(a.id) ? `, sessão ${sessions.get(a.id)!.n} de ${sessions.get(a.id)!.total}` : ''}{a.price ? ` - ${brl(a.price)}` : ''}{extraFee(a) ? <span className="lt-in"> + {extraLabel(a)} {brl(extraFee(a))}</span> : null}</div>
        {phoneRow(a)}
        <TransportBox appt={a} staff />
        {outcome(a)}
        {actions(a)}
      </div>
    );
  };

  // calendario
  const y = month.getFullYear();
  const m = month.getMonth();
  const cells: (string | null)[] = Array(new Date(y, m, 1).getDay()).fill(null);
  for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) cells.push(toDateKey(new Date(y, m, d)));
  const perDay = new Map<string, { n: number; pend: number }>();
  all.forEach((a) => {
    if (a.status === 'cancelled') return;
    const c = perDay.get(a.date) || { n: 0, pend: 0 };
    c.n += 1;
    if (a.status === 'scheduled') c.pend += 1;
    perDay.set(a.date, c);
  });
  const blocked = new Set(calPro?.blockedDates || []);
  const selOff = calPro ? !resolveDayWindow(calPro, business.workingHours, selDay) : false;
  const dayItems = all.filter((a) => a.date === selDay).sort((a, b) => k(a).localeCompare(k(b)));
  const dayTitle = (d: string) => `${WD[parseDateKey(d).getDay()]}, ${fmt(d)}${d === today ? ' (hoje)' : ''}`;
  const filters = isOwner ? OWNER_FILTERS : PRO_FILTERS;
  const walkPros = isOwner ? ctx.professionals.filter((p) => p.active !== false) : ctx.professional ? [ctx.professional] : [];
  const overdue = pick('overdue', list || []);
  const overdueValue = overdue.reduce((s, a) => s + (Number(a.price) || 0), 0);

  // resumo do dia do profissional
  const mine = isOwner ? [] : list || [];
  const todays = mine.filter((a) => a.date === today && a.status !== 'cancelled' && a.status !== 'no_show');
  const next = mine.filter((a) => isOpen(a.status) && a.date >= today && !isOverdue(a)).sort((a, b) => k(a).localeCompare(k(b)))[0];

  const runBulk = async () => {
    setBusy(true);
    try {
      await Promise.all(overdue.map((a) => setStatus(a.id, 'completed')));
      toast(`${overdue.length} atendimentos concluídos`);
      setBulk(false);
      setFilter('completed');
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={isOwner ? undefined : 'pro-area'}>
      <header className="bar-header">
        <h1>{isOwner ? 'Agendamentos' : 'Minha Agenda'}</h1>
        <p>{isOwner ? 'Atualiza sozinho quando chega um agendamento novo' : `${ctx.professional?.name || profile.name}`}</p>
        {!isOwner || walkPros.length ? <button className="pill-btn" onClick={() => setWalkIn(view === 'calendario' && selDay >= today ? selDay : null)}><MI n="add" />Encaixe</button> : null}
      </header>

      {!isOwner && list ? (
        <div className="day-sum">
          <div className="nums">
            <div><b>{todays.length}</b><span>{todays.length === 1 ? 'atendimento hoje' : 'atendimentos hoje'}</span></div>
            {showSums ? <div><b>{brl(todays.reduce((s, a) => s + (Number(a.price) || 0), 0))}</b><span>previsto para hoje</span></div> : null}
          </div>
          <div className="next">
            <MI n="schedule" size={18} />
            <span>{next
              ? <>Próximo: <b>{next.date === today ? 'hoje' : fmtW(next.date)} às {next.time}</b>, {next.clientName}</>
              : 'Nenhum atendimento marcado daqui para frente.'}</span>
          </div>
        </div>
      ) : null}

      {isOwner || list ? (
        <div className="toggle2">
          <button className={view === 'lista' ? 'active' : ''} onClick={() => setView('lista')}><MI n="view-list" />Lista</button>
          <button className={view === 'calendario' ? 'active' : ''} onClick={() => setView('calendario')}><MI n="date-range" />Calendário</button>
        </div>
      ) : null}

      {isOwner ? (
        <>
          <div className="search-box">
            <MI n="search" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por cliente, serviço ou profissional" aria-label="Buscar" />
          </div>
          {ctx.professionals.length > 1 || proFilter ? (
            <div className="fchips" role="group" aria-label="Profissional">
              <button className={`fchip card-bg${proFilter ? '' : ' active'}`} onClick={() => setProFilter('')}>Toda a equipe</button>
              {ctx.professionals.map((p) => <button key={p.id} className={`fchip card-bg${proFilter === p.id ? ' active' : ''}`} onClick={() => setProFilter(p.id)}>{p.name.split(' ')[0]}</button>)}
            </div>
          ) : null}
        </>
      ) : null}

      {error ? <div className="notice err">{error}</div> : null}
      {overdue.length > 0 && filter !== 'overdue' ? (
        <div className="notice overdue">
          <b>Atendimentos sem finalizar.</b> {overdueText(overdue.length, showSums ? overdueValue : null)}{' '}
          <button className="link-btn" onClick={() => { setView('lista'); setFilter('overdue'); }}>Finalizar agora</button>
        </div>
      ) : null}
      {filter === 'overdue' && view === 'lista' && overdue.length > 0 ? (
        <div className="notice overdue">
          Estes atendimentos já passaram. Toque em <b>Concluir</b> se o cliente foi atendido{showSums ? ' (o valor entra na soma da semana e do mês)' : ''} ou em <b>Não veio</b> se ele faltou.
          {overdue.length > 1 ? <div style={{ marginTop: 8 }}><button className="abtn ok" onClick={() => setBulk(true)}>Concluir todos ({overdue.length})</button></div> : null}
        </div>
      ) : null}

      {view === 'lista' ? (
        <>
          <div className={`fchips${isOwner ? '' : ' wrap'}`}>
            {filters.map(([f, label]) => (
              <button key={f} className={`fchip${isOwner ? '' : ' card-bg'}${filter === f ? ' active' : ''}`} onClick={() => setFilter(f)}>
                {label}{!isOwner || f !== 'all' ? ` (${pick(f, all).length})` : ''}
              </button>
            ))}
          </div>
          <div className="agenda-list">
            {list === null && !error ? <Spinner /> : !groups.length ? <p className="empty-text" style={{ marginTop: 30 }}>Nenhum agendamento aqui.</p>
              : isOwner ? groups.map(ownerCard) : groups.flatMap((g) => g.items).map((a) => proCard(a, true))}
          </div>
        </>
      ) : (
        <div className="agenda-list" style={{ paddingTop: 14 }}>
          <div className="cal">
            <div className="cal-head">
              <button aria-label="Mês anterior" onClick={() => setMonth(new Date(y, m - 1, 1))}><MI n="chevron-left" /></button>
              <strong>{MONTHS_FULL[m]} {y}</strong>
              <button aria-label="Próximo mês" onClick={() => setMonth(new Date(y, m + 1, 1))}><MI n="chevron-right" /></button>
            </div>
            <div className="cal-grid">
              {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => <div key={i} className="dow">{d}</div>)}
              {cells.map((d, i) => {
                if (!d) return <div key={'e' + i} />;
                const c = perDay.get(d);
                const isBlocked = blocked.has(d);
                const off = !isBlocked && calPro ? !resolveDayWindow(calPro, business.workingHours, d) : false;
                const cls = ['cal-day', d === today ? 'today' : '', c?.pend ? 'pend' : '', isBlocked ? 'blocked' : '', off ? 'offday' : ''].join(' ');
                return (
                  <button key={d} className={cls} aria-pressed={selDay === d} onClick={() => setSelDay(d)} aria-label={`${longDate(d)}: ${c?.n || 0} agendamentos`}>
                    {parseDateKey(d).getDate()}
                    {c?.n ? <span className="cal-count">{c.n}</span> : null}
                  </button>
                );
              })}
            </div>
            <p className="cal-legend">{calPro ? 'Riscado: dia bloqueado. Cinza: folga. ' : isOwner ? 'Escolha um profissional acima para ver as folgas dele. ' : ''}Amarelo: tem agendamento a confirmar.</p>
          </div>
          <div style={{ margin: '14px 0 10px' }}>
            <div className="day-title">{dayTitle(selDay)}</div>
            <div className="day-sub">{dayItems.length ? plural(dayItems.length, 'agendamento') : 'Nenhum agendamento'}</div>
          </div>
          {selOff && !blocked.has(selDay) ? <div className="note"><MI n="event-busy" />Folga: {isOwner ? 'o profissional não atende' : 'você não atende'} neste dia</div> : null}
          {blocked.has(selDay) ? <div className="note"><MI n="block" />Dia bloqueado {isOwner ? 'nos horários do profissional' : 'em Meus Horários'}</div> : null}
          {selDay >= today && !selOff && !blocked.has(selDay) && walkPros.length ? (
            <button className="day-encaixe" onClick={() => setWalkIn(selDay)}><MI n="add" size={18} />Encaixe neste dia</button>
          ) : null}
          {!dayItems.length ? <p className="empty-text">Nenhum agendamento neste dia.</p> : dayItems.map((a) => (isOwner ? ownerCard({ id: a.id, items: [a] }) : proCard(a, false)))}
        </div>
      )}

      <PushCard compact />

      {action ? (
        <Sheet onClose={() => !busy && setAction(null)} label={action.title}>
          <h2>{action.title}</h2>
          <p style={{ textAlign: 'center' }}><strong>{action.appt.clientName}</strong>, {action.appt.serviceName}<br />{action.all ? action.all.map((a) => `${shortDate(a.date)} às ${a.time}`).join('; ') : `${longDate(action.appt.date)} às ${action.appt.time}`}</p>
          {action.undo ? <p className="hint" style={{ textAlign: 'center' }}>O atendimento volta para Confirmado{action.appt.status === 'completed' ? ' e o valor sai da receita' : ''}.</p>
            : (action.status === 'cancelled' || action.status === 'confirmed') && !isWalkIn(action.appt) ? <p style={{ fontSize: 13, color: 'var(--light-text)', marginTop: 10, textAlign: 'center' }}>O cliente recebe o aviso no celular.</p> : null}
          <div className="actions">
            <button className="btn ghost" disabled={busy} onClick={() => setAction(null)}>Voltar</button>
            <button className={`btn${action.danger ? ' warn' : ' ok'}`} disabled={busy} onClick={runAction}>{busy ? 'Salvando…' : action.button}</button>
          </div>
        </Sheet>
      ) : null}

      {bulk ? (
        <Sheet onClose={() => !busy && setBulk(false)} label="Concluir todos">
          <h2>Concluir {overdue.length} atendimentos?</h2>
          <p style={{ textAlign: 'center' }}>Todos os atendimentos que já passaram serão marcados como concluídos{showSums ? ` e ${brl(overdueValue)} entra na receita` : ''}. Se algum cliente faltou, marque ele como <b>Não veio</b> antes.</p>
          <div className="actions">
            <button className="btn ghost" disabled={busy} onClick={() => setBulk(false)}>Voltar</button>
            <button className="btn ok" disabled={busy} onClick={runBulk}>{busy ? 'Salvando…' : 'Concluir todos'}</button>
          </div>
        </Sheet>
      ) : null}

      {move ? <MoveSheet appt={move} professionals={isOwner ? ctx.professionals.filter((p) => p.active !== false || p.id === move.professionalId) : walkPros} business={business} onClose={() => setMove(null)} /> : null}

      {walkIn !== false ? (
        <WalkInSheet
          initialDate={walkIn} isOwner={isOwner} businessId={business.id} business={business}
          professionals={walkPros} startPro={calPro?.id}
          onClose={() => setWalkIn(false)}
        />
      ) : null}
    </div>
  );
};

const MoveSheet = ({ appt, professionals, business, onClose }: {
  /** dono: a equipe toda, para poder passar o atendimento para outra pessoa */
  appt: StaffAppt; professionals: Professional[]; business: NonNullable<ReturnType<typeof useStaffContext>['business']>; onClose: () => void;
}) => {
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [service, setService] = useState<Service | null>(null);
  useEffect(() => {
    if (appt.serviceId) getService(business.id, appt.serviceId).then(setService).catch(() => undefined);
  }, [appt.serviceId, business.id]);
  const can = service ? professionalsForService(professionals, service) : professionals;
  const options = professionals.filter((p) => p.id === appt.professionalId || can.includes(p));
  const [proId, setProId] = useState(appt.professionalId);
  const professional = options.find((p) => p.id === proId) || null;
  const save = async () => {
    if (!date || !time || !professional) return;
    setBusy(true);
    try {
      await reschedule(appt.id, date, time, professional.id);
      toast(`Remarcado para ${shortDate(date)}, ${time}`);
      onClose();
    } catch (e) {
      toast(friendlyError(e));
      setBusy(false);
    }
  };
  return (
    <Sheet onClose={() => !busy && onClose()} label="Remarcar">
      <h2>Remarcar</h2>
      <p><strong>{appt.clientName}</strong>, {appt.serviceName}. Hoje está em {shortDate(appt.date)}, {appt.time}.</p>
      {options.length > 1 || !professional ? (
        <>
          <h3>Profissional</h3>
          {!professional ? <p className="hint">{appt.professionalName || 'O profissional'} saiu da equipe. Escolha quem vai atender.</p> : null}
          <div className="pick-pros">
            {options.map((x) => (
              <button key={x.id} className="pick-pro" aria-pressed={proId === x.id} onClick={() => { setProId(x.id); setDate(null); setTime(null); }}>
                <Avatar src={x.image} name={x.name} className="round" />
                <span>{x.name.split(' ')[0]}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}
      {professional ? <SlotPicker key={professional.id} professional={professional} business={business} durationMin={parseDurationMin(appt.duration)}
        ignoreAppointmentId={appt.id} paused={busy} date={date} time={time} onChange={(d, t) => { setDate(d); setTime(t); }} /> : null}
      <div className="actions">
        <button className="btn ghost" disabled={busy} onClick={onClose}>Voltar</button>
        <button className="btn" disabled={!professional || !date || !time || busy} onClick={save}>{busy ? 'Salvando…' : 'Remarcar'}</button>
      </div>
    </Sheet>
  );
};

const WalkInSheet = (p: {
  initialDate: string | null; startPro?: string; isOwner: boolean; businessId: string;
  business: NonNullable<ReturnType<typeof useStaffContext>['business']>;
  professionals: Professional[]; onClose: () => void;
}) => {
  const [services, setServices] = useState<Service[] | null>(null);
  const [proId, setProId] = useState<string | null>(p.professionals.length === 1 ? p.professionals[0].id : p.professionals.find((x) => x.id === p.startPro)?.id || null);
  const [serviceId, setServiceId] = useState<string>('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [date, setDate] = useState<string | null>(p.initialDate);
  const [time, setTime] = useState<string | null>(null);
  /** sessoes do pacote ja escolhidas neste encaixe */
  const [picks, setPicks] = useState<{ date: string; time: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const offer = homeOffer(p.business);
  const [inHome, setInHome] = useState(offer?.mode === 'home');
  const [address, setAddress] = useState('');

  useEffect(() => {
    return watchServices(p.businessId, setServices, () => setServices([]));
  }, [p.businessId]);

  const pro = p.professionals.find((x) => x.id === proId) || null;
  const svcList = (services || []).filter((s) => !pro || professionalsForService([pro], s).length);
  const service = svcList.find((s) => s.id === serviceId) || null;
  const n = service ? sessionsOf(service) : 1;
  const prices = service ? splitPrice(finalPrice(service), n) : [];
  const duration = service ? parseDurationMin(service.duration) : 0;
  const gap = duration + (offer && inHome ? offer.travelMin : 0);
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const current = date && time ? { date, time } : null;
  const clash = !!current && picks.some((x) => x.date === current.date && Math.abs(mins(x.time) - mins(current.time)) < gap);
  const all = [...picks, ...(current ? [current] : [])].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const can = !!pro && !!service && name.trim().length >= 2 && all.length > 0 && !clash;
  const reset = () => { setPicks([]); setTime(null); };

  const save = async () => {
    if (!can || !pro || !service) return;
    if (phone.trim() && !validPhone(phone)) return setErr(PHONE_ERROR);
    setBusy(true);
    setErr(null);
    try {
      await createWalkIn({
        businessId: p.businessId, serviceId: service.id, professionalId: pro.id, clientName: name, clientPhone: phone,
        sessions: all, price: finalPrice(service), ...(offer && inHome ? { homeVisit: { address: address.trim() } } : {}),
      });
      toast(`Encaixe marcado: ${name.trim()}, ${all.length > 1 ? `${all.length} sessões` : `${shortDate(all[0].date)} ${all[0].time}`}`);
      p.onClose();
    } catch (e) {
      setErr(friendlyError(e));
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={() => !busy && p.onClose()} label="Encaixe">
      <h2>Encaixe</h2>
      <p style={{ color: 'var(--cafe-2)', fontSize: 14 }}>Para cliente que marcou por telefone, WhatsApp ou no balcão. Já entra confirmado.</p>
      {p.isOwner ? (
        <>
          <h3>Profissional</h3>
          <div className="pick-pros">
            {p.professionals.map((x) => (
              <button key={x.id} className="pick-pro" aria-pressed={proId === x.id} onClick={() => { setProId(x.id); setServiceId(''); reset(); }}>
                <Avatar src={x.image} name={x.name} className="round" />
                <span>{x.name.split(' ')[0]}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}
      {pro ? (
        <>
          <h3>Serviço</h3>
          {services === null ? <Spinner /> : (
            <select className="field-select" value={serviceId} onChange={(e) => { setServiceId(e.target.value); reset(); }}>
              <option value="">Escolha o serviço</option>
              {svcList.map((s) => <option key={s.id} value={s.id}>{s.name} ({money(finalPrice(s))}{sessionsOf(s) > 1 ? `, ${sessionsOf(s)} sessões` : ''})</option>)}
            </select>
          )}
          <label className="field" style={{ marginTop: 14 }}><span>Nome do cliente</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Maria Silva" />
          </label>
          <label className="field"><span>Celular (opcional)</span>
            <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(16) 99999-9999" />
          </label>
          {offer?.mode === 'both' ? (
            <div className="toggle-row">
              <span>Atender na casa do cliente</span>
              <button className="switch" role="switch" aria-checked={inHome} aria-label="Atender na casa do cliente" onClick={() => { setInHome(!inHome); reset(); }} />
            </div>
          ) : null}
          {offer && inHome ? (
            <label className="field"><span>Endereço do cliente{offer.fee ? ` (deslocamento ${brl(offer.fee)})` : ''}</span>
              <input value={address} maxLength={200} onChange={(e) => setAddress(e.target.value)} placeholder="Rua, número e bairro" />
            </label>
          ) : null}
          {service ? (
            <SlotPicker professional={pro} business={p.business} durationMin={parseDurationMin(service.duration)} home={!!offer && inHome} paused={busy}
              date={date} time={time} onChange={(d, t) => { setDate(d); setTime(t); }} />
          ) : null}
          {service && n > 1 ? (
            <>
              <h3>Sessões do pacote</h3>
              {all.map((x, i) => (
                <div className="session-row" key={x.date + x.time}>
                  <span><span className="n">{i + 1}ª</span>{shortDate(x.date)}, {x.time} · {money(prices[i])}</span>
                  <button className="link-btn" onClick={() => (picks.includes(x) ? setPicks(picks.filter((y) => y !== x)) : setTime(null))}>Tirar</button>
                </div>
              ))}
              <p className="hint">{all.length ? `${all.length} de ${n} sessões.` : `O pacote tem ${n} sessões.`} Você pode marcar todas agora ou só algumas. Cada sessão entra com a parte dela no preço.</p>
              {current && !clash && all.length < n ? (
                <button className="btn small ghost" onClick={() => { setPicks([...picks, current]); setTime(null); }}>+ Escolher mais uma sessão</button>
              ) : null}
              {clash ? <p className="form-error">Esta sessão está no mesmo horário de outra que você já escolheu.</p> : null}
            </>
          ) : null}
        </>
      ) : null}
      {err ? <p className="form-error" style={{ marginTop: 12 }}>{err}</p> : null}
      <div className="actions">
        <button className="btn ghost" disabled={busy} onClick={p.onClose}>Voltar</button>
        <button className="btn" disabled={!can || busy} onClick={save}>{busy ? 'Salvando…' : 'Marcar encaixe'}</button>
      </div>
    </Sheet>
  );
};

