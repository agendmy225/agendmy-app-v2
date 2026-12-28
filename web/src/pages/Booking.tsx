import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { scrollToTop } from '../lib/scroll';
import { isStaff, useAuth } from '../auth';
import { homeOffer } from '../lib/homeService';
import { feeText, TRANSPORT_LABEL, transportFee, transportOffer } from '../lib/petTransport';
import type { Business, Professional, Service, TransportType } from '../lib/types';
import { createBooking, isBookable, watchBusiness, watchProfessionals, watchService } from '../lib/data';
import { finalPrice, friendlyError, longDate, money, MONTHS_FULL, professionalsForService, promoPct, sessionsOf, shortDate } from '../lib/format';
import { bookingDays, formatDuration, parseDateKey, parseDurationMin, resolveDayWindow, toDateKey, todayKey } from '../lib/schedule';
import { Avatar, BackButton, MI, Sheet, Spinner, toast } from '../components/ui';
import { agendaVersion, useFreeSlots } from '../lib/useFreeSlots';
import { policyText } from '../lib/policy';
import { PushCard } from '../components/PushCard';

interface Pick { date: string; time: string }

const Calendar = ({ value, onChange, isOff, taken }: {
  value: string | null; onChange: (d: string) => void; isOff: (d: string) => boolean; taken: Set<string>;
}) => {
  const days = useMemo(() => bookingDays(), []);
  const first = parseDateKey(days[0]);
  const last = parseDateKey(days[days.length - 1]);
  const [month, setMonth] = useState(() => (value ? parseDateKey(value) : first));
  const y = month.getFullYear();
  const m = month.getMonth();
  const start = new Date(y, m, 1);
  const cells: (string | null)[] = Array(start.getDay()).fill(null);
  for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) cells.push(toDateKey(new Date(y, m, d)));
  const canPrev = y > first.getFullYear() || m > first.getMonth();
  const canNext = y < last.getFullYear() || m < last.getMonth();
  const today = todayKey();
  const minKey = days[0];
  const maxKey = days[days.length - 1];
  return (
    <div className="cal">
      <div className="cal-head">
        <button aria-label="Mês anterior" disabled={!canPrev} onClick={() => setMonth(new Date(y, m - 1, 1))}><MI n="chevron-left" /></button>
        <strong>{MONTHS_FULL[m]} {y}</strong>
        <button aria-label="Próximo mês" disabled={!canNext} onClick={() => setMonth(new Date(y, m + 1, 1))}><MI n="chevron-right" /></button>
      </div>
      <div className="cal-grid">
        {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => <div key={i} className="dow">{d}</div>)}
        {cells.map((k, i) => {
          if (!k) return <div key={`e${i}`} />;
          const out = k < minKey || k > maxKey;
          const off = !out && isOff(k);
          const cls = ['cal-day', k === today ? 'today' : '', off ? 'off' : '', taken.has(k) ? 'taken' : ''].join(' ');
          return (
            <button key={k} className={cls} disabled={out || off} aria-pressed={value === k}
              aria-label={`${longDate(k)}${off ? ', sem atendimento' : ''}`} onClick={() => onChange(k)}>
              {parseDateKey(k).getDate()}
            </button>
          );
        })}
      </div>
      <p className="cal-legend">Dias riscados: o profissional não atende.</p>
    </div>
  );
};

const readPicks = (key: string): Pick[] => {
  try {
    const l = JSON.parse(sessionStorage.getItem(key) || '[]') as Pick[];
    return Array.isArray(l) ? l.filter((p) => p.date >= todayKey()) : [];
  } catch {
    return [];
  }
};

export const Booking = () => {
  const { id = '', serviceId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { user, profile } = useAuth();
  const staffUser = isStaff(profile);
  const loc = useLocation();
  const [biz, setBiz] = useState<Business | null | undefined>(undefined);
  const [service, setService] = useState<Service | null | undefined>(undefined);
  const [prosNow, setAllPros] = useState<Professional[] | null>(null);
  const allPros = useMemo(() => prosNow || [], [prosNow]);
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [wantsHome, setWantsHome] = useState(false);
  const [ride, setRide] = useState<TransportType | null>(null);
  const [rideAddress, setRideAddress] = useState('');
  const [rideRef, setRideRef] = useState('');

  const proId = params.get('pro');
  // horarios escolhidos ficam guardados na aba: recarregar ou entrar na conta nao perde o pacote
  const picksKey = `agendmy.horarios.${id}.${serviceId}.${proId || ''}`;
  const [picks, setPicks] = useState<Pick[]>(() => readPicks(picksKey));
  useEffect(() => {
    try {
      if (picks.length && !done) sessionStorage.setItem(picksKey, JSON.stringify(picks));
      else sessionStorage.removeItem(picksKey);
    } catch {
      /* navegador sem armazenamento */
    }
  }, [picks, done, picksKey]);
  const date = params.get('dia');

  useEffect(() => {
    setBiz(undefined);
    setService(undefined);
    setAllPros(null);
    // preco, taxas e agenda do profissional sempre os de agora
    const stops = [
      watchBusiness(id, setBiz),
      watchService(id, serviceId, setService),
      watchProfessionals(id, setAllPros, () => setAllPros([])),
    ];
    return () => stops.forEach((stop) => stop());
  }, [id, serviceId]);

  const pros = useMemo(() => (service ? professionalsForService(allPros, service) : []), [allPros, service]);
  const pro = pros.find((p) => p.id === proId) || (pros.length === 1 ? pros[0] : null);
  const n = service ? sessionsOf(service) : 1;
  const homeInfo = biz ? homeOffer(biz) : null;
  const atHome = homeInfo?.mode === 'home' || (homeInfo?.mode === 'both' && wantsHome);
  const durationMin = service ? parseDurationMin(service.duration) : 60;

  const setParam = (k: string, v: string | null) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    setParams(p, { replace: true });
  };

  const { slots, err: slotsErr } = useFreeSlots(
    pro && date && user ? { professionalId: pro.id, date, durationMin, home: atHome } : null, agendaVersion(pro, biz), saving || done,
  );
  useEffect(() => {
    // alguem marcou antes: tira da escolha o horario que acabou de ser ocupado
    if (!slots || saving || done) return;
    if (picks.some((p) => p.date === date && !slots.includes(p.time))) {
      setPicks(picks.filter((p) => p.date !== date || slots.includes(p.time)));
      setConfirm(false);
      toast('O horário escolhido não está mais livre. Escolha outro.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots]);

  if (biz === undefined || service === undefined || (biz && service && !prosNow)) return <Spinner />;
  if (!biz || !service) {
    return (
      <div className="empty" style={{ paddingTop: 80 }}>
        <h3>Serviço indisponível</h3>
        <p>Este serviço não está mais disponível para agendamento.</p>
        <Link to={`/e/${id}`} className="btn">Ver o estabelecimento</Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="done">
        <div className="check"><MI n="check" /></div>
        <h1>Agendamento realizado!</h1>
        <p>{service.name} com {pro?.name} em {biz.name}.</p>
        <div className="sessions" style={{ marginTop: 20, textAlign: 'left' }}>
          {picks.map((p, i) => (
            <div className="session-row" key={i}>
              <span>{n > 1 ? <span className="n">{i + 1}ª</span> : null}{longDate(p.date)}</span><strong>{p.time}</strong>
            </div>
          ))}
        </div>
        <p style={{ marginTop: 16, fontSize: 14 }}>O estabelecimento vai confirmar. Você acompanha tudo em Agendamentos.</p>
        <div style={{ margin: '20px -16px 0', textAlign: 'left' }}><PushCard /></div>
        <Link to="/agendamentos" className="btn block" style={{ marginTop: 20 }}>Ver meus agendamentos</Link>
        <Link to={`/e/${biz.id}`} className="btn ghost block" style={{ marginTop: 10 }}>Voltar ao estabelecimento</Link>
      </div>
    );
  }

  const offer = atHome ? null : transportOffer(biz);
  const rideType = offer ? ride : null;
  const fee = atHome ? homeInfo!.fee : offer && rideType ? transportFee(offer, rideType) : 0;
  const feeName = atHome ? 'deslocamento' : 'leva e traz';
  const place = { fee, address: rideAddress.trim(), reference: rideRef.trim() };
  const total = finalPrice(service) + fee * n;
  const bookable = isBookable(biz) && service.active !== false;
  const isOff = (d: string) => !pro || !resolveDayWindow(pro, biz.workingHours, d);
  const takenDays = new Set(picks.map((p) => p.date));
  const pickedHere = new Set(picks.filter((p) => p.date === date).map((p) => p.time));
  const back = encodeURIComponent(loc.pathname + loc.search);

  const toggleSlot = (time: string) => {
    if (!date) return;
    if (pickedHere.has(time)) {
      setPicks(picks.filter((p) => !(p.date === date && p.time === time)));
      return;
    }
    if (n === 1) setPicks([{ date, time }]);
    else if (picks.length < n) setPicks([...picks, { date, time }].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)));
  };

  const choosePro = (p: Professional) => {
    setPicks([]);
    const q = new URLSearchParams(params);
    q.set('pro', p.id);
    if (date && !resolveDayWindow(p, biz.workingHours, date)) q.delete('dia');
    setParams(q, { replace: true });
  };

  const save = async () => {
    if (!pro) return;
    setSaving(true);
    setSaveErr(null);
    try {
      await createBooking({ businessId: biz.id, serviceId: service.id, professionalId: pro.id, sessions: picks, price: finalPrice(service),
        ...(atHome ? { homeVisit: place } : rideType ? { transport: { type: rideType, ...place } } : {}),
      });
      setConfirm(false);
      setDone(true);
      scrollToTop();
    } catch (e) {
      setSaveErr(friendlyError(e));
    } finally {
      setSaving(false);
    }
  };

  const full = picks.length === n;
  const next = () => {
    if ((rideType || atHome) && rideAddress.trim().length < 8) return toast('Digite o endereço completo: rua, número e bairro.');
    setConfirm(true);
  };
  const statusText = !pro ? 'Escolha o profissional' : !picks.length ? 'Escolha a data e o horário'
    : n > 1 ? `${picks.length} de ${n} sessões escolhidas` : `${shortDate(picks[0].date)}, ${picks[0].time}`;

  return (
    <div style={{ paddingBottom: 90 }}>
      <header className="bar-header">
        <BackButton fallback={`/e/${biz.id}`} className="bar-back" />
        <h1 style={{ padding: '0 40px' }}>{service.name}</h1>
        <p>{biz.name}{formatDuration(service.duration) ? ` · ⏱️ ${formatDuration(service.duration)}` : ''}{n > 1 ? ` · Pacote: ${n} sessões` : ''}</p>
      </header>

      {!isBookable(biz) ? <div className="notice">Este estabelecimento não está recebendo agendamentos no momento.</div>
        : !bookable ? <div className="notice">Este serviço não está disponível no momento. <Link className="link-btn" to={`/e/${biz.id}`}>Ver outros serviços</Link></div> : null}
      {staffUser ? <div className="notice">Você entrou com uma conta de estabelecimento ou profissional. Para agendar como cliente, use uma conta de cliente. Para marcar um cliente, use “+ Encaixe” na Agenda.</div> : null}

      <div className="step">
        <h2>Profissional</h2>
        {!pros.length ? <p className="empty">Nenhum profissional faz este serviço no momento.</p> : (
          <div className="pick-pros">
            {pros.map((p) => (
              <button key={p.id} className="pick-pro" aria-pressed={pro?.id === p.id} onClick={() => choosePro(p)}>
                <Avatar src={p.image} name={p.name} className="round" />
                <span>{p.name.split(' ')[0]}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {pro && homeInfo?.mode === 'both' ? (
        <div className="step">
          <h2>Onde vai ser o atendimento?</h2>
          <div role="radiogroup" aria-label="Onde vai ser o atendimento?">
            {([[false, 'No pet shop', 'Você leva o pet até lá'], [true, 'Na minha casa', 'O pet shop vai até você']] as [boolean, string, string][]).map(([v, label, sub]) => (
              <button key={label} className="lt-opt" role="radio" aria-checked={wantsHome === v} onClick={() => { if (wantsHome !== v) { setWantsHome(v); setPicks([]); } }}>
                <i />
                <span><b>{label}</b><small>{sub}</small></span>
                <strong>{v ? feeText(homeInfo.fee) : 'Grátis'}{v && n > 1 && homeInfo.fee ? <small>por sessão</small> : null}</strong>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {pro ? (
        <div className="step">
          <h2>{n > 1 ? `Datas das ${n} sessões` : 'Data'}</h2>
          <Calendar value={date} onChange={(d) => setParam('dia', d)} isOff={isOff} taken={takenDays} />
        </div>
      ) : null}

      {pro && date ? (
        <div className="step">
          <h2>Horário em {shortDate(date)}</h2>
          {!user ? (
            <div className="card" style={{ margin: 0 }}>
              <p>Entre na sua conta para ver os horários livres e agendar.</p>
              <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
                <Link className="btn small" to={`/entrar?tipo=cliente&volta=${back}`}>Entrar</Link>
                <Link className="btn small ghost" to={`/cadastro?volta=${back}`}>Criar conta</Link>
              </div>
            </div>
          ) : slotsErr ? <div className="notice err" style={{ margin: 0 }}>{slotsErr}</div>
            : slots === null ? <Spinner />
            : !slots.length ? <p style={{ color: 'var(--light-text)' }}>Nenhum horário livre neste dia. Escolha outra data.</p>
            : (
              <div className="slots">
                {slots.map((t) => (
                  <button key={t} className="slot" aria-pressed={pickedHere.has(t)} onClick={() => toggleSlot(t)}
                    disabled={!pickedHere.has(t) && n > 1 && full}>{t}</button>
                ))}
              </div>
            )}
        </div>
      ) : null}

      {n > 1 && picks.length ? (
        <div className="step">
          <h2>Sessões escolhidas</h2>
          <div className="sessions">
            {picks.map((p, i) => (
              <div className="session-row" key={p.date + p.time}>
                <span><span className="n">{i + 1}ª</span>{shortDate(p.date)}, {p.time}</span>
                <button aria-label="Remover sessão" onClick={() => setPicks(picks.filter((x) => x !== p))}><MI n="close" size={20} /></button>
              </div>
            ))}
          </div>
          {!full ? <p style={{ fontSize: 14, color: 'var(--light-text)', marginTop: 8 }}>Escolha mais {n - picks.length} {n - picks.length === 1 ? 'sessão' : 'sessões'} no calendário.</p> : null}
        </div>
      ) : null}

      {atHome && full ? (
        <div className="step">
          <h2>Atendimento na sua casa</h2>
          <p className="lt-note">{homeInfo!.fee ? `Taxa de deslocamento: ${money(homeInfo!.fee)}${n > 1 ? ' por sessão' : ''}.` : 'Sem taxa de deslocamento.'}{homeInfo!.area ? ` Região atendida: ${homeInfo!.area}` : ''}</p>
          <label className="field"><span>Seu endereço</span>
            <input value={rideAddress} maxLength={200} autoComplete="street-address" onChange={(e) => setRideAddress(e.target.value)} placeholder="Rua, número e bairro" />
          </label>
          <label className="field"><span>Referência (opcional)</span>
            <input value={rideRef} maxLength={120} onChange={(e) => setRideRef(e.target.value)} placeholder="Ex.: portão azul" />
          </label>
        </div>
      ) : null}

      {offer && full ? (
        <div className="step">
          <h2>Como o pet vai?</h2>
          <div role="radiogroup" aria-label="Como o pet vai?">
            {([
              [null, 'Eu levo e busco', 'Você vai até o pet shop'],
              ['both', 'Buscar e entregar em casa', 'Ida e volta'],
              ['pickup', TRANSPORT_LABEL.pickup, 'Você retira o pet depois'],
              ['dropoff', TRANSPORT_LABEL.dropoff, 'Você leva o pet até lá'],
            ] as [TransportType | null, string, string][]).map(([type, label, sub]) => (
              <button key={label} className="lt-opt" role="radio" aria-checked={rideType === type} onClick={() => setRide(type)}>
                <i />
                <span><b>{label}</b><small>{sub}</small></span>
                <strong>{type ? feeText(transportFee(offer, type)) : 'Grátis'}{type && n > 1 && transportFee(offer, type) > 0 ? <small>por sessão</small> : null}</strong>
              </button>
            ))}
          </div>
          {rideType ? (
            <div style={{ marginTop: 14 }}>
              {offer.area ? <p className="lt-note">Região atendida: {offer.area}</p> : null}
              <label className="field"><span>{rideType === 'dropoff' ? 'Endereço para entregar o pet' : 'Endereço para buscar o pet'}</span>
                <input value={rideAddress} maxLength={200} autoComplete="street-address" onChange={(e) => setRideAddress(e.target.value)} placeholder="Rua, número e bairro" />
              </label>
              <label className="field"><span>Referência (opcional)</span>
                <input value={rideRef} maxLength={120} onChange={(e) => setRideRef(e.target.value)} placeholder="Ex.: portão azul" />
              </label>
              <p className="lt-note">O horário escolhido é o do atendimento. O pet shop combina com você a hora {rideType === 'dropoff' ? 'de entregar' : 'de buscar'}.</p>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="summary-bar">
        <div className="grow">
          <strong>{money(total)}</strong>
          {statusText}{fee ? `. Inclui ${feeName} ${money(fee * n)}` : ''}
        </div>
        <button className="btn" disabled={!full || !pro || !bookable || !user || staffUser} onClick={next}>Continuar</button>
      </div>

      {confirm && pro ? (
        <Sheet onClose={() => !saving && setConfirm(false)} label="Confirmar agendamento">
          <h2>Confirmar agendamento</h2>
          <div className="white-box">
            <div className="info-row"><span>Serviço</span><strong>{service.name}</strong></div>
            <div className="info-row"><span>Profissional</span><strong>{pro.name}</strong></div>
            <div className="info-row"><span>Local</span><strong>{atHome ? 'Na minha casa' : biz.name}</strong></div>
            {picks.map((p, i) => (
              <div className="info-row" key={i}>
                <span>{n > 1 ? `${i + 1}ª sessão` : 'Quando'}</span><strong>{shortDate(p.date)}, {p.time}</strong>
              </div>
            ))}
            <div className="info-row"><span>Valor{n > 1 ? ' do pacote' : ''}</span><strong>
              {promoPct(service) ? <><span className="price-old">{money(service.price)}</span> </> : null}
              {money(finalPrice(service))}
              {promoPct(service) ? <span className="disc">-{promoPct(service)}%</span> : null}
            </strong></div>
            {rideType || atHome ? (
              <>
                <div className="info-row"><span>{atHome ? 'Deslocamento' : 'Leva e traz'}</span><strong>{rideType ? `${TRANSPORT_LABEL[rideType]}, ` : ''}{fee ? `${n > 1 ? `${n} x ` : ''}${money(fee)}` : 'grátis'}</strong></div>
                <div className="info-row"><span>Endereço</span><strong>{rideAddress.trim()}{rideRef.trim() ? ` (${rideRef.trim()})` : ''}</strong></div>
                <div className="info-row"><span>Total</span><strong>{money(total)}</strong></div>
              </>
            ) : null}
          </div>
          <p style={{ fontSize: 13, color: 'var(--light-text)', marginTop: 12 }}>
            {policyText(biz)}
          </p>
          {saveErr ? <p className="form-error" style={{ marginTop: 12 }}>{saveErr}</p> : null}
          <div className="actions">
            <button className="btn ghost" disabled={saving} onClick={() => setConfirm(false)}>Voltar</button>
            <button className="btn" disabled={saving} onClick={save}>{saving ? 'Agendando…' : 'Confirmar'}</button>
          </div>
        </Sheet>
      ) : null}
    </div>
  );
};
