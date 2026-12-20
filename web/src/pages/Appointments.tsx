// Meus Agendamentos: igual ao AppointmentsScreen do app.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { isStaff, useAuth } from '../auth';
import type { Appointment, AppointmentStatus } from '../lib/types';
import { cancelAppointment, getBusiness, markRead, watchMyAppointments } from '../lib/data';
import { friendlyError, longDate } from '../lib/format';
import { parseDateKey, todayKey } from '../lib/schedule';
import { Img, Sheet, Spinner, toast } from '../components/ui';
import { PushCard } from '../components/PushCard';

const TEXT: Record<AppointmentStatus, string> = {
  scheduled: 'Aguardando confirmação', confirmed: 'Confirmado', completed: 'Concluído', cancelled: 'Cancelado', no_show: 'Não compareceu',
};
const COLOR: Record<AppointmentStatus, string> = {
  scheduled: 'var(--warning)', confirmed: 'var(--primary)', completed: 'var(--success)', cancelled: 'var(--error)', no_show: 'var(--error)',
};
const NOTICE: Record<string, string> = {
  confirmed: 'agendamento confirmado', rescheduled: 'horário alterado', cancelled: 'cancelado pelo estabelecimento',
  completed: 'atendimento concluído', no_show: 'falta registrada',
};
const isOpen = (s: AppointmentStatus) => s === 'scheduled' || s === 'confirmed';
const key = (a: Appointment) => a.date + ' ' + a.time;
const fmt = (d: string) => parseDateKey(d).toLocaleDateString('pt-BR');
const brl = (v: number) => `R$ ${(Number(v) || 0).toFixed(2).replace('.', ',')}`;

const logoCache = new Map<string, Promise<string | undefined>>();
const Thumb = ({ businessId }: { businessId: string }) => {
  const [src, setSrc] = useState<string | undefined>();
  useEffect(() => {
    if (!logoCache.has(businessId)) logoCache.set(businessId, getBusiness(businessId).then((b) => b?.logo || b?.coverImage || b?.imageUrl).catch(() => undefined));
    let alive = true;
    logoCache.get(businessId)!.then((u) => alive && setSrc(u));
    return () => {
      alive = false;
    };
  }, [businessId]);
  return <div className="appt-thumb" style={{ background: 'var(--light-gray)', overflow: 'hidden' }}><Img src={src} /></div>;
};

interface Group { id: string; items: Appointment[]; upcoming: boolean; sortKey: string }

const hoursUntil = (a: Appointment) => {
  const d = parseDateKey(a.date);
  const [h, m] = a.time.split(':').map(Number);
  d.setHours(h || 0, m || 0);
  return (d.getTime() - Date.now()) / 3600000;
};

export const Appointments = () => {
  const { user, ready, profile } = useAuth();
  const [list, setList] = useState<(Appointment & { clientNotice?: { type?: string }; reviewed?: boolean })[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const [cancel, setCancel] = useState<Appointment | null>(null);
  const [busy, setBusy] = useState(false);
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
      const next = items.find((a) => isOpen(a.status) && a.date >= today);
      return { id, items, upcoming: !!next, sortKey: next ? key(next) : key(items[items.length - 1]) };
    });
    return {
      upcoming: out.filter((g) => g.upcoming).sort((a, b) => a.sortKey.localeCompare(b.sortKey)),
      past: out.filter((g) => !g.upcoming).sort((a, b) => b.sortKey.localeCompare(a.sortKey)),
    };
  }, [list]);

  if (!ready) return <Spinner />;
  if (isStaff(profile)) return <Navigate to="/painel" replace />;

  const header = <div className="screen-header"><h1>Meus Agendamentos</h1></div>;
  if (!user) {
    return (
      <>
        {header}
        <div className="empty-box"><p>Entre na sua conta para ver seus agendamentos.</p><Link to="/entrar?tipo=cliente&volta=%2Fagendamentos" className="btn">Entrar</Link></div>
      </>
    );
  }

  const shown = groups[tab];
  const today = todayKey();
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
        <button role="tab" aria-selected={tab === 'upcoming'} onClick={() => setTab('upcoming')}>Próximos</button>
        <button role="tab" aria-selected={tab === 'past'} onClick={() => setTab('past')}>Anteriores</button>
      </div>
      {err ? <div className="notice err">{err}</div> : null}
      {list === null && !err ? <Spinner /> : null}
      {list !== null && !shown.length ? (
        <div className="empty-box">
          <p>{tab === 'upcoming' ? 'Você não tem agendamentos próximos.' : 'Você não tem agendamentos anteriores.'}</p>
          {tab === 'upcoming' ? <Link to="/" className="btn">Agendar Serviço</Link> : null}
        </div>
      ) : null}
      <div className="appt-list">
        {tab === 'upcoming' && shown.length ? <PushCard compact /> : null}
        {shown.map((g) => {
          const item = g.items.find((a) => isOpen(a.status) && a.date >= today) || g.items[0];
          const pkg = g.items.length > 1;
          const total = g.items.reduce((s, a) => s + (Number(a.price) || 0), 0);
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
                          {isOpen(s.status) && s.date >= today ? <button className="btn danger-text" style={{ fontSize: 12 }} onClick={() => setCancel(s)}>Cancelar</button> : null}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="dtl">
                      <span className="dt">{fmt(item.date)} às {item.time}</span>
                      <span className="stt" style={{ color: COLOR[item.status] }}>{TEXT[item.status]}</span>
                    </div>
                  )}
                  {(pkg ? total : item.price) ? <div className="pr">{brl(pkg ? total : item.price)}</div> : null}
                  <Link to={`/e/${item.businessId}`} className="hint">Ver estabelecimento</Link>
                </div>
              </div>
              {!pkg && isOpen(item.status) && item.date >= today ? (
                <button className="appt-cancel" onClick={() => setCancel(item)}>Cancelar agendamento</button>
              ) : !g.upcoming ? (
                <>
                  {!pkg && item.status === 'completed' && !(item as { reviewed?: boolean }).reviewed ? <Link className="appt-review" to={`/avaliar/${item.businessId}?ag=${item.id}`}>Avaliar Serviço</Link> : null}
                  <Link className="appt-again" to={`/e/${item.businessId}/agendar/${item.serviceId}?pro=${item.professionalId}`}>Agendar novamente</Link>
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
          {hoursUntil(cancel) < 24 ? <div className="notice" style={{ margin: '12px 0 0' }}>Faltam menos de 24 horas. O estabelecimento pode cobrar pelo cancelamento.</div> : null}
          <div className="actions">
            <button className="btn ghost" disabled={busy} onClick={() => setCancel(null)}>Manter</button>
            <button className="btn warn" disabled={busy} onClick={doCancel}>{busy ? 'Cancelando…' : 'Cancelar'}</button>
          </div>
        </Sheet>
      ) : null}
    </>
  );
};
