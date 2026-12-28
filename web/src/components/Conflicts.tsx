// Aviso antes de mudar horario ou bloquear um dia que ja tem cliente marcado.
import type { StaffAppt } from '../lib/staff';
import { shortDate } from '../lib/format';
import { Sheet } from './ui';

const MAX = 6;
export const ConflictSheet = ({ list, busy, onBack, onSave }: { list: StaffAppt[]; busy: boolean; onBack: () => void; onSave: () => void }) => (
  <Sheet onClose={() => !busy && onBack()} label="Clientes já marcados">
    <h2>{list.length === 1 ? 'Já tem 1 cliente marcado' : `Já tem ${list.length} clientes marcados`}</h2>
    <p>{list.length === 1 ? 'Este atendimento fica' : 'Estes atendimentos ficam'} fora do novo horário:</p>
    <div className="sessions" style={{ margin: '12px 0' }}>
      {list.slice(0, MAX).map((a) => (
        <div className="session-row" key={a.id}><span>{a.clientName}, {a.serviceName}</span><strong>{shortDate(a.date)}, {a.time}</strong></div>
      ))}
    </div>
    {list.length > MAX ? <p className="hint">E mais {list.length - MAX}.</p> : null}
    <p>Se salvar, eles continuam marcados. Depois, remarque ou cancele cada um na agenda, e o cliente recebe o aviso.</p>
    <div className="actions">
      <button className="btn ghost" disabled={busy} onClick={onBack}>Voltar</button>
      <button className="btn warn" disabled={busy} onClick={onSave}>{busy ? 'Salvando…' : 'Salvar assim mesmo'}</button>
    </div>
  </Sheet>
);
