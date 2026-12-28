// Painel (Dashboard) do dono: igual ao DashboardScreen do app.
import { extraFee } from '../../lib/petTransport';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { StaffGate } from '../../components/StaffGate';
import { BackButton, MI, Sheet, Spinner, toast } from '../../components/ui';
import { isOverdue, useStaffAppointments, type StaffAppt } from '../../lib/staff';
import { OverdueNoticeView } from '../../components/OverdueNotice';
import { watchServices } from '../../lib/data';
import { parseDateKey, toDateKey } from '../../lib/schedule';
import { reviewsText } from '../../lib/format';
import type { Business, Professional } from '../../lib/types';

type Period = 'today' | 'week' | 'month' | 'next30' | 'lastMonth' | 'custom';
const PERIODS: [Period, string][] = [
  ['today', 'Hoje'], ['week', '7 dias'], ['month', 'Este mês'], ['next30', 'Próximos 30 dias'], ['lastMonth', 'Mês passado'], ['custom', 'Escolher datas'],
];
const brl = (v: number) => `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const fmt = (d: string) => parseDateKey(d).toLocaleDateString('pt-BR');
const SITE = 'https://agendmy.com.br';

const range = (p: Period, a: string, b: string) => {
  const n = new Date();
  const today = toDateKey(n);
  const d = (y: number, m: number, day: number) => toDateKey(new Date(y, m, day));
  if (p === 'custom') return a <= b ? { start: a, end: b } : { start: b, end: a };
  if (p === 'next30') return { start: today, end: d(n.getFullYear(), n.getMonth(), n.getDate() + 29) };
  if (p === 'today') return { start: today, end: today };
  if (p === 'week') return { start: d(n.getFullYear(), n.getMonth(), n.getDate() - 6), end: today };
  if (p === 'month') return { start: d(n.getFullYear(), n.getMonth(), 1), end: d(n.getFullYear(), n.getMonth() + 1, 0) };
  return { start: d(n.getFullYear(), n.getMonth() - 1, 1), end: d(n.getFullYear(), n.getMonth(), 0) };
};

const Stat = ({ value, label, color }: { value: string | number; label: string; color?: string }) => (
  <div className="stat"><b style={color ? { color } : undefined}>{value}</b><span>{label}</span></div>
);

const shareText = async (title: string, text: string, url: string) => {
  try {
    if (navigator.share) await navigator.share({ title, text, url });
    else {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast('Link copiado');
    }
  } catch {
    /* cancelado */
  }
};

const Body = ({ business, professionals }: { business: Business; professionals: Professional[] }) => {
  const { list } = useStaffAppointments('owner', business.id);
  const [services, setServices] = useState<number | null>(null);
  const [period, setPeriod] = useState<Period>('month');
  const [tab, setTab] = useState<'overview' | 'losses'>('overview');
  const now = new Date();
  const [cStart, setCStart] = useState(toDateKey(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [cEnd, setCEnd] = useState(toDateKey(now));
  const [pickPro, setPickPro] = useState(false);

  useEffect(() => {
    return watchServices(business.id, (s) => setServices(s.length), () => setServices(0));
  }, [business.id]);

  const appts: StaffAppt[] = list || [];
  const today = toDateKey(new Date());
  const t = useMemo(() => {
    const l = appts.filter((a) => a.date === today);
    const active = l.filter((a) => a.status !== 'cancelled');
    return {
      count: active.length,
      pendingAll: appts.filter((a) => a.status === 'scheduled' && a.date >= today).length,
      expected: active.filter((a) => a.status !== 'no_show').reduce((s, a) => s + a.price, 0),
      done: l.filter((a) => a.status === 'completed').reduce((s, a) => s + a.price, 0),
    };
  }, [appts, today]);
  const r = range(period, cStart, cEnd);
  const p = useMemo(() => {
    const l = appts.filter((a) => a.date >= r.start && a.date <= r.end);
    const completed = l.filter((a) => a.status === 'completed');
    const noShow = l.filter((a) => a.status === 'no_show');
    const cancelled = l.filter((a) => a.status === 'cancelled');
    const late = l.filter((a) => isOverdue(a));
    const open = l.filter((a) => (a.status === 'scheduled' || a.status === 'confirmed') && !isOverdue(a));
    const revenue = completed.reduce((s, a) => s + a.price, 0);
    const attended = completed.length + noShow.length;
    return {
      transport: completed.reduce((s, a) => s + extraFee(a), 0),
      total: l.length,
      pending: l.filter((a) => a.status === 'scheduled').length,
      confirmed: l.filter((a) => a.status === 'confirmed').length,
      completed: completed.length, cancelled: cancelled.length, noShow: noShow.length, revenue,
      expected: open.reduce((s, a) => s + a.price, 0),
      late: late.length, lateValue: late.reduce((s, a) => s + a.price, 0),
      lost: cancelled.concat(noShow).reduce((s, a) => s + a.price, 0),
      ticket: completed.length ? revenue / completed.length : 0,
      attendanceRate: attended ? completed.length / attended : 0,
      cancelRate: l.length ? cancelled.length / l.length : 0,
      losses: cancelled.concat(noShow).sort((x, y) => (y.date + y.time).localeCompare(x.date + x.time)),
    };
  }, [appts, r.start, r.end]);

  if (list === null) return <Spinner text="Carregando painel..." />;
  const rating = Number(business.rating) || 0;

  return (
    <div style={{ paddingBottom: 24 }}>
      <OverdueNoticeView list={list} />
      <div className="dsec">
        <h2>Hoje, {fmt(today)}</h2>
        <div className="stats">
          <Stat value={t.count} label="Agendamentos" />
          <Stat value={t.pendingAll} label="A confirmar (todas as datas)" color={t.pendingAll ? 'var(--warning)' : undefined} />
          <Stat value={brl(t.expected)} label="Previsto hoje" />
          <Stat value={brl(t.done)} label="Recebido hoje" color="var(--success)" />
        </div>
      </div>

      <div className="fchips wrap" style={{ padding: '12px 12px 0' }}>
        {PERIODS.map(([k, l]) => <button key={k} className={`fchip${period === k ? ' active' : ''}`} onClick={() => setPeriod(k)}>{l}</button>)}
      </div>
      {period === 'custom' ? (
        <div className="date-row">
          <label><MI n="date-range" size={18} />De <input type="date" value={cStart} onChange={(e) => e.target.value && setCStart(e.target.value)} /></label>
          <label><MI n="date-range" size={18} />Até <input type="date" value={cEnd} onChange={(e) => e.target.value && setCEnd(e.target.value)} /></label>
        </div>
      ) : null}
      <p className="range-text">{r.start === r.end ? `Atendimentos do dia ${fmt(r.start)}` : `Atendimentos marcados de ${fmt(r.start)} a ${fmt(r.end)}`}</p>

      <div className="toggle2" style={{ margin: '6px 12px 0', background: '#fff' }}>
        <button className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}>Visão geral</button>
        <button className={tab === 'losses' ? 'active' : ''} onClick={() => setTab('losses')}>Cancelamentos e faltas ({p.cancelled + p.noShow})</button>
      </div>

      {tab === 'overview' ? (
        <>
          <div className="dsec">
            <h2>Estatísticas</h2>
            <div className="stats">
              <Stat value={p.total} label="Total (todos os status)" />
              <Stat value={p.pending} label="A confirmar" color={p.pending ? 'var(--warning)' : undefined} />
              <Stat value={p.confirmed} label="Confirmados" color="var(--primary)" />
              <Stat value={p.completed} label="Concluídos" color="var(--success)" />
              <Stat value={p.cancelled} label="Cancelados" color="var(--error)" />
              <Stat value={p.noShow} label="Faltas" color="var(--error)" />
            </div>
          </div>
          <div className="dsec">
            <h2>Receita</h2>
            <div className="revenue"><b>{brl(p.revenue)}</b><span>Recebido (atendimentos concluídos)</span>{p.transport ? <span>Mais {brl(p.transport)} de leva e traz e deslocamento</span> : null}</div>
            {p.late ? (
              <Link to="/painel?filtro=finalizar" className="qa" style={{ color: 'var(--warning)' }}>
                <MI n="warning" /><span>{brl(p.lateValue)} de {p.late} atendimento{p.late > 1 ? 's' : ''} sem finalizar neste período. Finalize para somar na receita.</span>
              </Link>
            ) : null}
            <div className="stats">
              <Stat value={brl(p.expected)} label="A receber (agendados)" />
              <Stat value={brl(p.ticket)} label="Ticket médio" />
              <Stat value={pct(p.attendanceRate)} label="Comparecimento" color="var(--success)" />
              <Stat value={brl(p.lost)} label="Perdido (cancel. e faltas)" color="var(--error)" />
            </div>
          </div>
          <div className="dsec">
            <h2>Seu negócio</h2>
            <div className="stats">
              <Stat value={rating ? rating.toFixed(1).replace('.', ',') : '-'} label={`Nota (${reviewsText(business.reviewCount)})`} color="#FFC107" />
              <Stat value={professionals.length} label="Profissionais" />
              <Stat value={services ?? '…'} label="Serviços ativos" />
            </div>
          </div>
        </>
      ) : (
        <div className="dsec">
          <div className="stats">
            <Stat value={p.cancelled} label="Cancelados" color="var(--error)" />
            <Stat value={p.noShow} label="Faltas" color="var(--error)" />
            <Stat value={pct(p.cancelRate)} label="Taxa de cancelamento" />
            <Stat value={brl(p.lost)} label="Valor perdido" color="var(--error)" />
          </div>
          {!p.losses.length ? <p className="empty-text">Nenhum cancelamento ou falta neste período.</p> : p.losses.map((a) => (
            <div className="loss" key={a.id}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{a.clientName}</b>
                <span>{a.serviceName}{a.professionalName ? ` · ${a.professionalName}` : ''}</span>
                <span>{fmt(a.date)} às {a.time}</span>
              </div>
              <span className="badge" style={{ background: a.status === 'no_show' ? 'var(--light-text)' : 'var(--error)' }}>{a.status === 'no_show' ? 'Faltou' : 'Cancelado'}</span>
            </div>
          ))}
        </div>
      )}

      <div className="dsec">
        <h2>Ações rápidas</h2>
        <Link to="/painel" className="qa"><MI n="event" /><span>Gerenciar agendamentos</span></Link>
        <Link to="/negocio/servicos" className="qa"><MI n="content-cut" /><span>Gerenciar serviços</span></Link>
        <Link to="/negocio/profissionais" className="qa"><MI n="group" /><span>Gerenciar profissionais</span></Link>
        <Link to="/negocio/relatorios" className="qa"><MI n="assessment" /><span>Relatórios financeiros</span></Link>
        <button className="qa" onClick={() => shareText('Compartilhar Estabelecimento', `Agende seu horário com a gente pelo AgendMy: ${business.name}`, `${SITE}/e/${business.id}`)}><MI n="share" /><span>Compartilhar link</span></button>
        <button className="qa" onClick={() => {
          if (!professionals.length) toast('Cadastre um profissional primeiro.');
          else if (professionals.length === 1) shareText(professionals[0].name, `Conheça ${professionals[0].name}. Veja o perfil e agende seu horário:`, `${SITE}/p/${professionals[0].id}`);
          else setPickPro(true);
        }}><MI n="person-add" /><span>Compartilhar perfil</span></button>
      </div>

      {pickPro ? (
        <Sheet onClose={() => setPickPro(false)} label="Escolha o profissional">
          <h2>Escolha o profissional</h2>
          {professionals.map((pr) => (
            <button key={pr.id} className="menu-item" onClick={() => { setPickPro(false); shareText(pr.name, `Conheça ${pr.name}${pr.specialty ? ` - ${pr.specialty}` : ''}. Veja o perfil e agende seu horário:`, `${SITE}/p/${pr.id}`); }}>
              <MI n="person" /><span className="tx">{pr.name}{pr.specialty ? <small>{pr.specialty}</small> : null}</span>
            </button>
          ))}
        </Sheet>
      ) : null}
    </div>
  );
};

export const Dashboard = () => (
  <StaffGate role="owner">
    {({ business, professionals }) => (
      <>
        <header className="bar-header">
          <BackButton fallback="/negocio" className="bar-back" />
          <h1>Painel</h1>
          <p>Atualiza sozinho com os agendamentos</p>
        </header>
        <Body business={business} professionals={professionals} />
      </>
    )}
  </StaffGate>
);
