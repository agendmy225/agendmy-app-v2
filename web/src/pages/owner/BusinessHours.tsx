import { useState } from 'react';
import { Page, StaffGate } from '../../components/StaffGate';
import { toast } from '../../components/ui';
import { ConflictSheet } from '../../components/Conflicts';
import { saveBusiness, useBusinessPros } from '../../lib/owner';
import { outsideHours, upcomingAppts, type StaffAppt } from '../../lib/staff';
import { friendlyError } from '../../lib/format';
import type { Business, DayHours } from '../../lib/types';

export const WEEK: [string, string][] = [
  ['monday', 'Segunda'], ['tuesday', 'Terça'], ['wednesday', 'Quarta'], ['thursday', 'Quinta'],
  ['friday', 'Sexta'], ['saturday', 'Sábado'], ['sunday', 'Domingo'],
];

const Form = ({ business }: { business: Business }) => {
  const [wh, setWh] = useState<Record<string, Required<DayHours>>>(() => Object.fromEntries(WEEK.map(([k]) => {
    const d = business.workingHours?.[k] || {};
    return [k, { open: d.open !== false && !!d.start, start: d.start || '09:00', end: d.end || '18:00' }];
  })));
  const [busy, setBusy] = useState(false);
  const upd = (k: string, v: Partial<DayHours>) => setWh((p) => ({ ...p, [k]: { ...p[k], ...v } }));

  const pros = useBusinessPros(business.id);
  const [conflicts, setConflicts] = useState<StaffAppt[] | null>(null);

  const save = async (sure = false) => {
    for (const [k, label] of WEEK) {
      const d = wh[k];
      if (d.open && (!d.start || !d.end || d.start >= d.end)) return toast(`${label}: o horário de fechar precisa ser depois do de abrir.`);
    }
    setBusy(true);
    try {
      if (!sure && pros) {
        const hit = (await upcomingAppts(business.id)).filter((a) => {
          const pro = pros.find((p) => p.id === a.professionalId);
          return pro && outsideHours(a, pro, wh) && !outsideHours(a, pro, business.workingHours);
        });
        if (hit.length) return setConflicts(hit);
      }
      setConflicts(null);
      await saveBusiness(business.id, { workingHours: wh });
      toast('Horário salvo');
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="form-page">
      <p style={{ color: 'var(--cafe-2)', fontSize: 14, marginBottom: 8 }}>
        Vale para quem não tem horário próprio. O horário de cada profissional fica em Profissionais.
      </p>
      <div className="white-box">
        {WEEK.map(([k, label]) => (
          <div className="hours-row" key={k}>
            <strong>{label}</strong>
            <button className="switch" role="switch" aria-checked={wh[k].open} aria-label={`${label} aberto`} onClick={() => upd(k, { open: !wh[k].open })} />
            {wh[k].open ? (
              <div className="times">
                abre <input type="time" value={wh[k].start} onChange={(e) => upd(k, { start: e.target.value })} />
                fecha <input type="time" value={wh[k].end} onChange={(e) => upd(k, { end: e.target.value })} />
              </div>
            ) : <div className="times">Fechado</div>}
          </div>
        ))}
      </div>
      <div className="save-bar"><button className="btn block" disabled={busy} onClick={() => save()}>{busy ? 'Salvando…' : 'Salvar horário'}</button></div>
      {conflicts ? <ConflictSheet list={conflicts} busy={busy} onBack={() => setConflicts(null)} onSave={() => save(true)} /> : null}
    </div>
  );
};

export const BusinessHours = () => (
  <StaffGate role="owner">
    {({ business }) => <Page title="Horário de funcionamento" sub={business.name} back="/negocio/config"><Form key={business.id} business={business} /></Page>}
  </StaffGate>
);
