// Relatorios Financeiros: igual ao FinancialReportsScreen do app (mes atual ao vivo + relatorios salvos).
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, Timestamp, where,
} from 'firebase/firestore';
import { db } from '../../firebase';
import { Page, StaffGate } from '../../components/StaffGate';
import { MI, Sheet, Spinner, toast } from '../../components/ui';
import { useLiveReload } from '../../lib/live';
import { friendlyError, toMillis } from '../../lib/format';
import { parseDateKey, toDateKey } from '../../lib/schedule';

type Period = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
interface Report {
  id?: string; period: Period; startDate: unknown; endDate: unknown; createdAt?: unknown;
  /** taxas de leva e traz e de deslocamento: a parte da receita dos servicos, sem comissao */
  transportRevenue?: number;
  totalRevenue: number; totalCommission?: number; totalAppointments: number; completedAppointments: number; canceledAppointments: number; noShowAppointments?: number;
  professionalCommissions: Record<string, { name: string; totalRevenue: number; appointmentsCount: number; commission: number; commissionRate?: number }>;
  serviceRevenue: Record<string, { name: string; totalRevenue: number; appointmentsCount: number }>;
}
const PERIOD_LABEL: Record<Period, string> = { daily: 'Diário', weekly: 'Semanal', monthly: 'Mensal', yearly: 'Anual', custom: 'Personalizado' };
const brl = (v: number) => `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;
const rate = (v: unknown) => {
  const n = Number(v);
  return !isFinite(n) || n <= 0 ? 0 : n > 1 ? n / 100 : n;
};
const price = (v: unknown) => {
  const n = typeof v === 'string' ? Number(v.replace(/[^\d,.-]/g, '').replace(',', '.')) : Number(v);
  return isFinite(n) && n > 0 ? n : 0;
};
const fd = (v: unknown) => {
  const ms = v instanceof Date ? v.getTime() : toMillis(v);
  return ms ? new Date(ms).toLocaleDateString('pt-BR') : 'N/A';
};
const label = (r: Report) => {
  const a = fd(r.startDate);
  const b = fd(r.endDate);
  if (r.period === 'daily') return `Diário - ${a}`;
  if (r.period === 'weekly') return `Semanal - ${a} a ${b}`;
  if (r.period === 'monthly') return `Mensal - ${a.split('/')[1]}/${a.split('/')[2]}`;
  if (r.period === 'yearly') return `Anual - ${a.split('/')[2]}`;
  return `Personalizado - ${a} a ${b}`;
};

const apptsQuery = (businessId: string, start: Date, end: Date) =>
  query(collection(db, 'appointments'), where('businessId', '==', businessId),
    where('date', '>=', toDateKey(start)), where('date', '<=', toDateKey(end)));

/** Mesma conta do app (services/financialReports.ts). */
const compute = async (businessId: string, start: Date, end: Date): Promise<Omit<Report, 'period' | 'startDate' | 'endDate'>> => {
  const b = await getDoc(doc(db, 'businesses', businessId));
  if (!b.exists()) throw new Error('Estabelecimento não encontrado.');
  const defaultRate = rate(b.get('defaultCommissionRate'));
  const snap = await getDocs(apptsQuery(businessId, start, end));
  const appts = snap.docs.map((d) => d.data());
  const done = appts.filter((a) => a.status === 'completed');
  const profIds = [...new Set(done.map((a) => a.professionalId).filter(Boolean))] as string[];
  const svcIds = [...new Set(done.map((a) => a.serviceId).filter(Boolean))] as string[];
  const profs: Record<string, Record<string, unknown>> = {};
  const svcNames: Record<string, string> = {};
  await Promise.all([
    ...profIds.map(async (id) => { profs[id] = (await getDoc(doc(db, 'professionals', id)).catch(() => null))?.data() || {}; }),
    ...svcIds.map(async (id) => { svcNames[id] = (await getDoc(doc(db, 'businesses', businessId, 'services', id)).catch(() => null))?.get('name') || ''; }),
  ]);
  let totalRevenue = 0;
  let totalCommission = 0;
  const pc: Report['professionalCommissions'] = {};
  const sr: Report['serviceRevenue'] = {};
  done.forEach((a) => {
    const p = price(a.price);
    totalRevenue += p;
    if (a.serviceId) {
      sr[a.serviceId] ||= { name: svcNames[a.serviceId] || a.serviceName || 'Serviço', totalRevenue: 0, appointmentsCount: 0 };
      sr[a.serviceId].totalRevenue += p;
      sr[a.serviceId].appointmentsCount += 1;
    }
    if (a.professionalId) {
      const pr = profs[a.professionalId] || {};
      const r = rate(pr.commissionRate) || defaultRate;
      pc[a.professionalId] ||= { name: String(pr.name || a.professionalName || 'Profissional'), totalRevenue: 0, appointmentsCount: 0, commission: 0, commissionRate: r };
      const e = pc[a.professionalId];
      e.totalRevenue += p;
      e.appointmentsCount += 1;
      const c = Math.round(p * r * 100) / 100;
      e.commission = Math.round((e.commission + c) * 100) / 100;
      totalCommission += c;
    }
  });
  return {
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    transportRevenue: Math.round(done.reduce((s, a) => s + price(a.transport?.fee) + price(a.homeVisit?.fee), 0) * 100) / 100,
    totalCommission: Math.round(totalCommission * 100) / 100,
    totalAppointments: appts.length,
    completedAppointments: done.length,
    canceledAppointments: appts.filter((a) => a.status === 'cancelled' || a.status === 'canceled').length,
    noShowAppointments: appts.filter((a) => a.status === 'no_show').length,
    professionalCommissions: pc,
    serviceRevenue: sr,
  };
};

const Body = ({ businessId, defaultRate }: { businessId: string; defaultRate: unknown }) => {
  const [list, setList] = useState<Report[] | null>(null);
  const [sel, setSel] = useState<Report | null>(null);
  const [gen, setGen] = useState(false);
  const [period, setPeriod] = useState<Period>('monthly');
  const today = toDateKey(new Date());
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const n = new Date();
    const s = new Date(n.getFullYear(), n.getMonth(), 1);
    const e = new Date(n.getFullYear(), n.getMonth() + 1, 0);
    const saved = await getDocs(query(collection(db, 'businesses', businessId, 'financialReports'), orderBy('createdAt', 'desc'), limit(10)))
      .then((q) => q.docs.map((d) => ({ id: d.id, ...d.data() }) as Report)).catch(() => [] as Report[]);
    try {
      const live = await compute(businessId, s, e);
      setList([{ id: 'ao-vivo', period: 'monthly', startDate: s, endDate: e, createdAt: new Date(), ...live }, ...saved]);
    } catch {
      setList(saved);
    }
  }, [businessId]);
  useEffect(() => {
    load();
  }, [load]);
  useLiveReload(() => {
    const n = new Date();
    return [apptsQuery(businessId, new Date(n.getFullYear(), n.getMonth(), 1), new Date(n.getFullYear(), n.getMonth() + 1, 0))];
  }, load, businessId);

  const generate = async () => {
    if (!(rate(defaultRate) > 0)) {
      toast('Configure a taxa de comissão em Configurações > Preferências para gerar relatórios.');
      return;
    }
    if (!start || !end) return toast('Escolha as datas.');
    if (start > end) return toast('A data inicial deve ser anterior à data final.');
    if (start > today) return toast('A data inicial não pode ser no futuro.');
    setBusy(true);
    try {
      const s = parseDateKey(start);
      const e = parseDateKey(end);
      const data = await compute(businessId, s, e);
      const rep: Report = { period, startDate: Timestamp.fromDate(s), endDate: Timestamp.fromDate(e), ...data };
      let id: string | undefined;
      try {
        id = (await addDoc(collection(db, 'businesses', businessId, 'financialReports'), { businessId, ...rep, createdAt: serverTimestamp() })).id;
      } catch {
        /* mostra mesmo sem salvar */
      }
      setList((l) => {
        const [live, ...rest] = l || [];
        const r = { ...rep, id, createdAt: new Date() };
        return live?.id === 'ao-vivo' ? [live, r, ...rest] : [r, ...(l || [])];
      });
      setGen(false);
      toast('Relatório financeiro gerado com sucesso!');
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (r: Report) => {
    if (!r.id || r.id === 'ao-vivo') return;
    if (!window.confirm('Tem certeza de que deseja excluir este relatório? Esta ação não pode ser desfeita.')) return;
    try {
      await deleteDoc(doc(db, 'businesses', businessId, 'financialReports', r.id));
      setList((l) => (l || []).filter((x) => x.id !== r.id));
      setSel(null);
      toast('Relatório excluído com sucesso.');
    } catch {
      toast('Ocorreu um erro ao excluir o relatório. Tente novamente.');
    }
  };

  if (list === null) return <Spinner text="Carregando relatórios..." />;
  return (
    <div style={{ padding: '12px 12px 90px' }}>
      {!(rate(defaultRate) > 0) ? (
        <div className="white-box" style={{ marginBottom: 12, fontSize: 13 }}>
          Para calcular comissões, defina a taxa padrão em <Link to="/negocio/config/preferencias" style={{ color: 'var(--primary)', fontWeight: 700 }}>Preferências</Link>.
        </div>
      ) : null}
      {!list.length ? <p className="empty-text">Nenhum relatório encontrado</p> : list.map((r) => (
        <div key={r.id || label(r)} className="rep-card" role="button" tabIndex={0} onClick={() => setSel(r)}>
          <div className="rep-top">
            <b>{r.id === 'ao-vivo' ? `Mês atual (ao vivo) - ${fd(r.startDate).slice(3)}` : label(r)}</b>
            {r.id && r.id !== 'ao-vivo' ? <button aria-label="Excluir" onClick={(e) => { e.stopPropagation(); remove(r); }}><MI n="delete" size={20} color="var(--error)" /></button> : null}
          </div>
          <small>{r.id === 'ao-vivo' ? 'Atualizado agora' : `Gerado em: ${fd(r.createdAt)}`}</small>
          <div className="rep-sum">
            <div><span>Receita Total</span><b style={{ color: 'var(--success)' }}>{brl(r.totalRevenue)}</b></div>
            <div><span>Agendamentos</span><b>{r.totalAppointments}</b></div>
          </div>
          <small className="more">Toque para ver detalhes</small>
        </div>
      ))}

      <button className="fab" aria-label="Gerar relatório" onClick={() => setGen(true)}><MI n="add" size={30} /></button>

      {sel ? (
        <Sheet onClose={() => setSel(null)} label="Relatório Financeiro">
          <h2>Relatório Financeiro</h2>
          <p style={{ color: 'var(--light-text)', marginTop: -6, marginBottom: 10 }}>{sel.id === 'ao-vivo' ? 'Mês atual (ao vivo)' : label(sel)}</p>
          <h3 className="rep-h">Resumo</h3>
          <div className="rep-line"><span>Receita Total</span><b>{brl(sel.totalRevenue)}</b></div>
          {sel.transportRevenue ? <div className="rep-line"><span>Leva e traz e deslocamento (à parte, sem comissão)</span><b>{brl(sel.transportRevenue)}</b></div> : null}
          {sel.totalCommission ? <div className="rep-line"><span>Comissões</span><b>{brl(sel.totalCommission)}</b></div> : null}
          <div className="rep-line"><span>Agendamentos Totais</span><b>{sel.totalAppointments}</b></div>
          <div className="rep-line"><span>Agendamentos Concluídos</span><b>{sel.completedAppointments}</b></div>
          <div className="rep-line"><span>Agendamentos Cancelados</span><b>{sel.canceledAppointments}</b></div>
          {sel.noShowAppointments ? <div className="rep-line"><span>Faltas</span><b>{sel.noShowAppointments}</b></div> : null}
          <h3 className="rep-h">Comissões por Profissional</h3>
          {!Object.keys(sel.professionalCommissions || {}).length ? <p className="hint">Nenhuma comissão calculada no período</p> :
            Object.entries(sel.professionalCommissions).map(([id, p]) => (
              <div key={id} className="rep-group">
                <b>{p.name}{p.commissionRate ? ` (${Math.round(p.commissionRate * 100)}%)` : ''}</b>
                <div className="rep-line"><span>Receita</span><span>{brl(p.totalRevenue)}</span></div>
                <div className="rep-line"><span>Agendamentos</span><span>{p.appointmentsCount}</span></div>
                <div className="rep-line"><span>Comissão</span><b>{brl(p.commission)}</b></div>
              </div>
            ))}
          <h3 className="rep-h">Receita por Serviço</h3>
          {!Object.keys(sel.serviceRevenue || {}).length ? <p className="hint">Nenhuma receita por serviço no período</p> :
            Object.entries(sel.serviceRevenue).sort((a, b) => b[1].totalRevenue - a[1].totalRevenue).map(([id, s]) => (
              <div key={id} className="rep-group">
                <b>{s.name}</b>
                <div className="rep-line"><span>Receita</span><span>{brl(s.totalRevenue)}</span></div>
                <div className="rep-line"><span>Agendamentos</span><span>{s.appointmentsCount}</span></div>
              </div>
            ))}
          <div className="actions" style={{ marginTop: 14 }}>
            {sel.id && sel.id !== 'ao-vivo' ? <button className="btn danger" onClick={() => remove(sel)}>Excluir Relatório</button> : null}
            <button className="btn" onClick={() => setSel(null)}>Fechar</button>
          </div>
        </Sheet>
      ) : null}

      {gen ? (
        <Sheet onClose={() => !busy && setGen(false)} label="Gerar relatório">
          <h2>Gerar Relatório Financeiro</h2>
          <span className="field-label">Período</span>
          <div className="fchips wrap" style={{ padding: '4px 0 10px' }}>
            {(Object.keys(PERIOD_LABEL) as Period[]).map((k) => <button key={k} className={`fchip${period === k ? ' active' : ''}`} onClick={() => setPeriod(k)}>{PERIOD_LABEL[k]}</button>)}
          </div>
          <label className="field"><span>Data Inicial</span><input type="date" value={start} max={today} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="field"><span>Data Final</span><input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          <div className="actions">
            <button className="btn ghost" disabled={busy} onClick={() => setGen(false)}>Cancelar</button>
            <button className="btn" disabled={busy} onClick={generate}>{busy ? 'Gerando…' : 'Gerar Relatório'}</button>
          </div>
        </Sheet>
      ) : null}
    </div>
  );
};

export const Reports = () => (
  <StaffGate role="owner">
    {({ business }) => (
      <Page title="Relatórios Financeiros" sub={business.name}>
        <Body businessId={business.id} defaultRate={(business as { defaultCommissionRate?: number }).defaultCommissionRate} />
      </Page>
    )}
  </StaffGate>
);
