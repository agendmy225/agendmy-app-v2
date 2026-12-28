// Meus Agendamentos: igual ao AppointmentsScreen do app.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { isStaff, useAuth } from '../auth';
import type { Appointment, AppointmentStatus, Business } from '../lib/types';
import { cancelAppointment, getBusiness, getService, markRead, watchBusiness, watchMyAppointments } from '../lib/data';
import { finalPrice, friendlyError, longDate, promoPct } from '../lib/format';
import { parseDateKey, todayKey } from '../lib/schedule';
import { Img, Sheet, Spinner, toast } from '../components/ui';
import { lateCancelText } from '../lib/policy';
import { extraFee, extraLabel } from '../lib/petTransport';
import { TransportBox } from '../components/TransportBox';
import { PushCard } from '../components/PushCard';

const TEXT: Record<AppointmentStatus, string> = {
  scheduled: 'Aguardando confirmação', confirmed: 'Confirmado', completed: 'Finalizado', cancelled: 'Cancelado', no_show: 'Não compareceu',
};
const COLOR: Record<AppointmentStatus, string> = {
  scheduled: 'var(--warning)', confirmed: 'var(--primary)', completed: 'var(--success)', cancelled: 'var(--error)', no_show: 'var(--error)',
};
const NOTICE: Record<string, string> = {
  confirmed: 'agendamento confirmado', rescheduled: 'horário alterado', cancelled: 'cancelado pelo estabelecimento',
  completed: 'atendimento concluído', no_show: 'falta registrada',
};
type Tab = 'scheduled' | 'confirmed' | 'completed' | 'cancelled';
const TABS: { id: Tab; label: string; empty: string }[] = [
  { id: 'scheduled', label: 'Aguardando confirmação', empty: 'Você não tem agendamentos aguardando confirmação.' },
  { id: 'confirmed', label: 'Confirmado', empty: 'Você não tem agendamentos confirmados.' },
  { id: 'completed', label: 'Finalizado', empty: 'Você não tem agendamentos finalizados.' },
  { id: 'cancelled', label: 'Cancelado', empty: 'Você não tem agendamentos cancelados.' },
];
/** Falta (no_show) fica junto dos cancelados. */
const tabOf = (s: AppointmentStatus): Tab => (s === 'no_show' ? 'cancelled' : s);
const isOpen = (s: AppointmentStatus) => s === 'scheduled' || s === 'confirmed';
const key = (a: Appointment) => a.date + ' ' + a.time;
const fmt = (d: string) => parseDateKey(d).toLocaleDateString('pt-BR');
const brl = (v: number) => `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;

const Thumb = ({ businessId }: { businessId: string }) => {
  const [src, setSrc] = useState<string | undefined>();
  useEffect(() => watchBusiness(businessId, (b) => setSrc(b?.logo || b?.coverImage || b?.imageUrl)), [businessId]);
  return <div className="appt-thumb" style={{ background: 'var(--light-gray)', overflow: 'hidden' }}><Img src={src} /></div>;
};

/** Valor do card; em promoção mostra também o preço cheio e a % de desconto. */
const Price = ({ item, total, old }: { item: Appointment; total: number; old: number }) => {
  const saved = Number(item.discountPercentage) > 0 && Number(item.originalPrice) > 0;
  const [promo, setPromo] = useState<{ pct: number; old: number } | null>(null);
  const { businessId, serviceId } = item;
  useEffect(() => {
    let alive = true;
    setPromo(null);
    if (saved || !serviceId || !total) return;
    // agendamentos antigos não guardam a promoção: só mostra se o valor pago bate com a promoção atual
    getService(businessId, serviceId).then((s) => {
      if (alive && s && promoPct(s) && Math.abs(finalPrice(s) - total) < 0.05) setPromo({ pct: promoPct(s), old: Number(s.price) });
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [saved, businessId, serviceId, total]);
  const p = saved ? { pct: Number(item.discountPercentage), old: old } : promo;
  return (
    <div className="pr">
      {p ? <><span className="price-old">{brl(p.old)}</span> </> : null}
      {brl(total)}
      {p ? <span className="disc">-{p.pct}%</span> : null}
    </div>
  );
};

interface Group { id: string; items: Appointment[]; main: Appointment; tab: Tab; upcoming: boolean; sortKey: string }

const hoursUntil = (a: Appointment) => {
  const d = parseDateKey(a.date);
  const [h, m] = a.time.split(':').map(Number);
  d.setHours(h || 0, m || 0);
  return (d.getTime() - Date.now()) / 3600000;
};

/** Depois da hora marcada quem resolve e o estabelecimento (concluido ou falta). */
const canCancel = (a: Appointment) => isOpen(a.status) && hoursUntil(a) > 0;

export const Appointments = () => {
  const { user, ready, profile } = useAuth();
  const [list, setList] = useState<(Appointment & { clientNotice?: { type?: string }; reviewed?: boolean })[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [picked, setPicked] = useState<Tab | null>(null);
  const [cancel, setCancel] = useState<Appointment | null>(null);
  const [busy, setBusy] = useState(false);
  // as regras de cancelamento sao as do estabelecimento
  const [cancelBiz, setCancelBiz] = useState<Business | null>(null);
  useEffect(() => {
    setCancelBiz(null);
    if (cancel) getBusiness(cancel.businessId).then(setCancelBiz).catch(() => undefined);
  }, [cancel]);
  const notices = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    if (!user) return;
    return watchMyAppointments(user.uid, (l) => {
      l.forEach((a) => {
        const x = a as Appointment & { clientNotice?: { type?: string } };
        if (x.clientUnread === true) {
          notices.current.set(x.packageId || x.id, NOTICE[x.clientNotice?.type || ''] || 'atualização');
          markRead(x.id).catch(() => undefined);
        }
      });
      setList(l);
    }, (e) => setErr(friendlyError(e)));
  }, [user]);

  const groups = useMemo(() => {
    const today = todayKey();
    const map = new Map<string, Appointment[]>();
    (list || []).forEach((a) => {
      const g = a.packageId || a.id;
      map.set(g, [...(map.get(g) || []), a]);
    });
    const out: Group[] = [...map.entries()].map(([id, items]) => {
      items.sort((a, b) => key(a).localeCompare(key(b)));
      // pacote: vale a próxima sessão em aberto; sem nenhuma, a última finalizada
      const next = items.find((a) => isOpen(a.status) && a.date >= today);
      const last = [...items].reverse();
      const main = next || last.find((a) => isOpen(a.status)) || last.find((a) => a.status === 'completed') || last[0];
      return { id, items, main, tab: tabOf(main.status), upcoming: !!next, sortKey: key(main) };
    });
    // primeiro os próximos (do mais perto ao mais longe), depois os que já passaram (mais recentes antes)
    return out.sort((a, b) => (a.upcoming !== b.upcoming ? (a.upcoming ? -1 : 1)
      : a.upcoming ? a.sortKey.localeCompare(b.sortKey) : b.sortKey.localeCompare(a.sortKey)));
  }, [list]);

  if (!ready) return <Spinner />;
  if (isStaff(profile)) return <Navigate to="/painel" replace />;

  const late = cancel && lateCancelText(cancelBiz, hoursUntil(cancel), Number(cancel.price) || 0);
  const header = <div className="screen-header"><h1>Meus Agendamentos</h1></div>;
  if (!user) {
    return (
      <>
        {header}
        <div className="empty-box"><p>Entre na sua conta para ver seus agendamentos.</p><Link to="/entrar?volta=%2Fagendamentos" className="btn">Entrar</Link></div>
      </>
    );
  }

  // ao abrir: a aba que tem novidade; senão a primeira com agendamento em aberto
  const tab: Tab = picked
    || groups.find((g) => notices.current.has(g.id))?.tab
    || (['scheduled', 'confirmed'] as const).find((t) => groups.some((g) => g.tab === t && g.upcoming))
    || 'scheduled';
  const shown = groups.filter((g) => g.tab === tab);
  const doCancel = async () => {
    if (!cancel) return;
    setBusy(true);
    try {
      await cancelAppointment(cancel.id);
      toast('Agendamento cancelado');
      setCancel(null);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {header}
      <div className="tabs2" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setPicked(t.id)}>{t.label}</button>
        ))}
      </div>
      {err ? <div className="notice err">{err}</div> : null}
      {list === null && !err ? <Spinner /> : null}
      {list !== null && !shown.length ? (
        <div className="empty-box">
          <p>{TABS.find((t) => t.id === tab)!.empty}</p>
          {tab === 'scheduled' || tab === 'confirmed' ? <Link to="/" className="btn">Agendar Serviço</Link> : null}
        </div>
      ) : null}
      <div className="appt-list">
        {(tab === 'scheduled' || tab === 'confirmed') && shown.length ? <PushCard compact /> : null}
        {shown.map((g) => {
          const item = g.main;
          const pkg = g.items.length > 1;
          // sessao cancelada nao entra no valor do pacote
          const live = g.items.some((a) => a.status !== 'cancelled') ? g.items.filter((a) => a.status !== 'cancelled') : g.items;
          const total = live.reduce((s, a) => s + (Number(a.price) || 0), 0);
          const review = g.items.some((a) => a.reviewed) ? null : [...g.items].reverse().find((a) => a.status === 'completed');
          const ride = live.reduce((s, a) => s + extraFee(a), 0);
          const notice = notices.current.get(g.id);
          return (
            <article className="appt-card" key={g.id}>
              {notice ? <div className="appt-new">Novo: {notice}</div> : null}
              <div className="appt-main">
                <Thumb businessId={item.businessId} />
                <div className="appt-info">
                  <div className="bn">{item.businessName}</div>
                  <div className="sv">{item.serviceName}</div>
                  {item.professionalName ? <div className="sv">com {item.professionalName}</div> : null}
                  {pkg ? (
                    <div className="pkg-box">
                      <b>Pacote: {g.items.length} sessões</b>
                      {g.items.map((s, i) => (
                        <div key={s.id}>
                          <span>Sessão {i + 1}: {fmt(s.date)} às {s.time} <span style={{ color: COLOR[s.status], fontWeight: 700 }}>{TEXT[s.status]}</span></span>
                          {canCancel(s) ? <button className="btn danger-text" style={{ fontSize: 12 }} onClick={() => setCancel(s)}>Cancelar</button> : null}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <>
                      <div className="dt">{fmt(item.date)} às {item.time}</div>
                      <div className="stt" style={{ color: COLOR[item.status] }}>{TEXT[item.status]}</div>
                    </>
                  )}
                  {(pkg ? total : item.price) ? <Price item={item} total={pkg ? total : Number(item.price)} old={(pkg ? live : [item]).reduce((s, a) => s + (Number(a.originalPrice) || 0), 0)} /> : null}
                  {ride ? <div className="sv">+ {extraLabel(item)} {brl(ride)} (total {brl(total + ride)})</div> : null}
                  <TransportBox appt={item} />
                  <Link to={`/e/${item.businessId}`} className="hint">Ver estabelecimento</Link>
                </div>
              </div>
              {!pkg && canCancel(item) ? (
                <button className="appt-cancel" onClick={() => setCancel(item)}>Cancelar agendamento</button>
              ) : review || !g.upcoming ? (
                <>
                  {review ? <Link className="appt-review" to={`/avaliar/${review.businessId}?ag=${review.id}`}>Avaliar Serviço</Link> : null}
                  {g.upcoming ? null : <Link className="appt-again" to={`/e/${item.businessId}/agendar/${item.serviceId}?pro=${item.professionalId}`}>Agendar novamente</Link>}
                </>
              ) : null}
            </article>
          );
        })}
      </div>

      {cancel ? (
        <Sheet onClose={() => !busy && setCancel(null)} label="Cancelar agendamento">
          <h2>Cancelar agendamento?</h2>
          <p style={{ textAlign: 'center' }}>{cancel.serviceName} em {cancel.businessName}<br />{longDate(cancel.date)} às {cancel.time}</p>
          {late ? <div className="notice" style={{ margin: '12px 0 0' }}>{late}</div> : null}
          <div className="actions">
            <button className="btn ghost" disabled={busy} onClick={() => setCancel(null)}>Manter</button>
            <button className="btn warn" disabled={busy} onClick={doCancel}>{busy ? 'Cancelando…' : 'Cancelar'}</button>
          </div>
        </Sheet>
      ) : null}
    </>
  );
};
