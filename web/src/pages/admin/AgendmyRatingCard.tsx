// Ficha do estabelecimento (Admin): dar, mudar ou tirar a Nota AgendMy.
import { useEffect, useState } from 'react';
import { MI, toast } from '../../components/ui';
import { agendmyRatingOf, CRITERIA, isComplete, removeAgendmyRating, saveAgendmyRating, scoreOf, type Marks } from '../../lib/agendmyRating';
import { friendlyError, ratingText } from '../../lib/format';
import type { Business } from '../../lib/types';

export const AgendmyRatingCard = ({ b }: { b: Business }) => {
  const saved = agendmyRatingOf(b);
  const { service = 0, place = 0, punctuality = 0 } = saved || {};
  const [m, setM] = useState<Marks>({ service, place, punctuality });
  const [busy, setBusy] = useState(false);
  useEffect(() => setM({ service, place, punctuality }), [service, place, punctuality]);

  const changed = m.service !== service || m.place !== place || m.punctuality !== punctuality;
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast(ok);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = () => {
    if (window.confirm(`Tirar a Nota AgendMy de "${b.name}"?`)) run(() => removeAgendmyRating(b.id), 'Nota AgendMy tirada.');
  };
  return (
    <div className="white-box">
      {CRITERIA.map(([k, label]) => (
        <div key={k} className="rep-line" style={{ alignItems: 'center' }}>
          <span>{label}</span>
          <span className="star-pick" role="radiogroup" aria-label={label}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} role="radio" aria-checked={m[k] === n} aria-label={`${label}: ${n} de 5`} className={n <= m[k] ? 'on' : ''} disabled={busy} onClick={() => setM({ ...m, [k]: n })}><MI n="star" size={28} /></button>
            ))}
          </span>
        </div>
      ))}
      <div className="rep-line" style={{ borderBottom: 0 }}><span>Nota AgendMy</span><b>{isComplete(m) ? ratingText(scoreOf(m)) : 'Sem nota'}</b></div>
      <p className="hint">É a média dos três itens. Aparece para os clientes separada das avaliações deles, que não mudam.</p>
      <div className="adm-actions">
        <button disabled={busy || !changed || !isComplete(m)} onClick={() => run(() => saveAgendmyRating(b.id, m), 'Nota AgendMy salva.')}>{saved ? 'Salvar mudança' : 'Dar nota'}</button>
        {saved ? <button disabled={busy} onClick={remove}>Tirar nota</button> : null}
      </div>
    </div>
  );
};
