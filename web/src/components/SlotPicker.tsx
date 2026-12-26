// Escolha de dia + horario livre (remarcar e encaixe).
import { useEffect, useMemo } from 'react';
import type { Business, Professional } from '../lib/types';
import { agendaVersion, useFreeSlots } from '../lib/useFreeSlots';
import { bookingDays, parseDateKey, resolveDayWindow, todayKey } from '../lib/schedule';
import { Spinner, toast } from './ui';

const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export const SlotPicker = ({ professional, business, durationMin, ignoreAppointmentId, home, paused, date, time, onChange }: {
  professional: Professional; business: Business | null; durationMin: number; ignoreAppointmentId?: string; home?: boolean;
  /** salvando: nao confere os horarios de novo */
  paused?: boolean;
  date: string | null; time: string | null; onChange: (date: string | null, time: string | null) => void;
}) => {
  const days = useMemo(
    () => bookingDays().filter((d) => resolveDayWindow(professional, business?.workingHours, d)),
    [professional, business],
  );
  const { slots, err } = useFreeSlots(
    date ? { professionalId: professional.id, date, durationMin, ignoreAppointmentId, home } : null, agendaVersion(professional, business), paused,
  );
  useEffect(() => {
    if (!slots || !time || paused || slots.includes(time)) return;
    onChange(date, null);
    toast('O horário escolhido não está mais livre. Escolha outro.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots]);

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
