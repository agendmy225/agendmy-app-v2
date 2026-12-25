// Escolha de dia + horario livre (remarcar e encaixe).
import { useEffect, useMemo, useState } from 'react';
import type { Business, Professional } from '../lib/types';
import { getFreeSlots } from '../lib/data';
import { friendlyError } from '../lib/format';
import { bookingDays, parseDateKey, resolveDayWindow, todayKey } from '../lib/schedule';
import { Spinner } from './ui';

const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export const SlotPicker = ({ professional, business, durationMin, ignoreAppointmentId, home, date, time, onChange }: {
  professional: Professional; business: Business | null; durationMin: number; ignoreAppointmentId?: string; home?: boolean;
  date: string | null; time: string | null; onChange: (date: string | null, time: string | null) => void;
}) => {
  const days = useMemo(
    () => bookingDays().filter((d) => resolveDayWindow(professional, business?.workingHours, d)),
    [professional, business],
  );
  const [slots, setSlots] = useState<string[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setSlots(null);
    setErr(null);
    if (!date) return;
    let alive = true;
    getFreeSlots({ professionalId: professional.id, date, durationMin, ignoreAppointmentId, home })
      .then((s) => alive && setSlots(s))
      .catch((e) => alive && setErr(friendlyError(e)));
    return () => {
      alive = false;
    };
  }, [professional.id, date, durationMin, ignoreAppointmentId, home]);

  const today = todayKey();
  return (
    <>
      <h3>Dia</h3>
      {!days.length ? <p style={{ color: 'var(--cafe-2)' }}>Sem dias de atendimento nos próximos 2 meses.</p> : (
        <div className="day-strip">
          {days.map((d) => {
            const dt = parseDateKey(d);
            return (
              <button key={d} className="day-chip" aria-pressed={date === d} onClick={() => onChange(d, null)}>
                <small>{d === today ? 'hoje' : WD[dt.getDay()]}</small>
                <strong>{dt.getDate()}</strong>
              </button>
            );
          })}
        </div>
      )}
      {date ? (
        <>
          <h3>Horário</h3>
          {err ? <p className="form-error">{err}</p> : slots === null ? <Spinner /> : !slots.length ? (
            <p style={{ color: 'var(--cafe-2)' }}>Nenhum horário livre neste dia.</p>
          ) : (
            <div className="slots">
              {slots.map((t) => (
                <button key={t} className="slot" aria-pressed={time === t} onClick={() => onChange(date, t)}>{t}</button>
              ))}
            </div>
          )}
        </>
      ) : null}
    </>
  );
};
