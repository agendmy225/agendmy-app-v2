// Gerenciar Avaliacoes: igual ao ReviewsManagementScreen do app.
import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { Page, StaffGate } from '../../components/StaffGate';
import { MI, Sheet, Spinner, toast } from '../../components/ui';
import { friendlyError, toMillis } from '../../lib/format';
import { normalizeText } from '../../lib/cityLocation';
import { recalcRatings as recalc } from '../../lib/reviews';

interface Rev {
  id: string; userName?: string; comment?: string; rating: number; status?: string; date?: unknown;
  professionalId?: string; professionalName?: string; professionalRating?: number; response?: { text: string; date?: unknown };
}
type F = 'all' | 'pending' | 'approved' | 'rejected';
const FILTERS: [F, string][] = [['all', 'Todas'], ['pending', 'Pendentes'], ['approved', 'Aprovadas'], ['rejected', 'Rejeitadas']];
const ST: Record<string, [string, string]> = {
  pending: ['Pendente', 'var(--warning)'], approved: ['Aprovada', 'var(--success)'], rejected: ['Rejeitada', 'var(--error)'],
};
const fdate = (v: unknown) => (toMillis(v) ? new Date(toMillis(v)).toLocaleDateString('pt-BR') : '');

const List = ({ businessId }: { businessId: string }) => {
  const [list, setList] = useState<Rev[] | null>(null);
  const [filter, setFilter] = useState<F>('all');
  const [search, setSearch] = useState('');
  const [reply, setReply] = useState<Rev | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => onSnapshot(query(collection(db, 'businesses', businessId, 'reviews'), orderBy('date', 'desc')),
    (s) => setList(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Rev)), () => setList([])), [businessId]);

  const shown = useMemo(() => {
    let l = list || [];
    if (filter !== 'all') l = l.filter((r) => r.status === filter);
    const q = normalizeText(search);
    if (q) l = l.filter((r) => normalizeText([r.userName, r.comment, r.professionalName].join(' ')).includes(q));
    return l;
  }, [list, filter, search]);

  const setStatus = async (r: Rev, status: 'approved' | 'rejected') => {
    try {
      await updateDoc(doc(db, 'businesses', businessId, 'reviews', r.id), { status });
      await recalc(businessId, r.professionalId).catch(() => undefined);
      toast(status === 'approved' ? 'Avaliação aprovada com sucesso!' : 'Avaliação rejeitada com sucesso!');
    } catch (e) {
      toast(friendlyError(e));
    }
  };

  const send = async () => {
    if (!reply || !text.trim()) return toast('Digite uma resposta.');
    setBusy(true);
    try {
      await updateDoc(doc(db, 'businesses', businessId, 'reviews', reply.id), { response: { text: text.trim(), date: serverTimestamp() } });
      toast('Resposta enviada!');
      setReply(null);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  if (list === null) return <Spinner text="Carregando avaliações..." />;
  return (
    <>
      <div className="search-box">
        <MI n="search" />
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por cliente, comentário ou profissional" />
      </div>
      <div className="fchips">
        {FILTERS.map(([k, l]) => <button key={k} className={`fchip${filter === k ? ' active' : ''}`} onClick={() => setFilter(k)}>{l}</button>)}
      </div>
      <div className="agenda-list">
        {!shown.length ? <p className="empty-text">Nenhuma avaliação encontrada</p> : shown.map((r) => {
          const st = ST[r.status || 'pending'] || ST.pending;
          return (
            <div className="ag-card" key={r.id}>
              <div className="ag-top">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="ag-client">{r.userName || 'Cliente'}</div>
                  <div style={{ fontSize: 12, color: 'var(--light-text)' }}>{fdate(r.date)}</div>
                </div>
                <span className="badge" style={{ background: st[1] }}>{st[0]}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
                <span style={{ color: '#FFC107', fontSize: 18, letterSpacing: 1 }}>{'★★★★★'.slice(0, Math.round(r.rating))}<span style={{ color: '#ddd' }}>{'☆☆☆☆☆'.slice(0, 5 - Math.round(r.rating))}</span></span>
                {r.professionalName ? <span style={{ fontSize: 13, color: 'var(--light-text)' }}>Profissional: {r.professionalName}</span> : null}
              </div>
              {r.comment ? <p style={{ marginTop: 6, fontSize: 14 }}>{r.comment}</p> : <p style={{ marginTop: 6, fontSize: 13, color: 'var(--light-text)' }}>Só estrelas, sem comentário.</p>}
              {r.response?.text ? (
                <div className="owner-resp">
                  <b>Sua resposta:</b>
                  <p>{r.response.text}</p>
                  <p style={{ fontSize: 11, color: 'var(--light-text)', marginTop: 4 }}>Respondido em {fdate(r.response.date)}</p>
                </div>
              ) : null}
              <div className="ag-actions">
                {(r.status || 'pending') === 'pending' ? (
                  <>
                    <button className="abtn ok" onClick={() => setStatus(r, 'approved')}>Aprovar</button>
                    <button className="abtn danger" onClick={() => setStatus(r, 'rejected')}>Rejeitar</button>
                  </>
                ) : null}
                <button className="abtn" onClick={() => { setReply(r); setText(r.response?.text || ''); }}>{r.response ? 'Editar Resposta' : 'Responder'}</button>
              </div>
            </div>
          );
        })}
      </div>
      {reply ? (
        <Sheet onClose={() => !busy && setReply(null)} label="Responder avaliação">
          <h2>{reply.response ? 'Editar Resposta' : 'Responder Avaliação'}</h2>
          <div className="rev-card" style={{ background: 'var(--card)' }}>
            <span className="nm">{reply.userName}</span>
            {reply.comment ? <p className="cm">{reply.comment}</p> : null}
          </div>
          <label className="field"><span>Sua Resposta</span>
            <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Digite sua resposta para esta avaliação..." />
          </label>
          <div className="actions">
            <button className="btn ghost" disabled={busy} onClick={() => setReply(null)}>Cancelar</button>
            <button className="btn" disabled={busy} onClick={send}>{busy ? 'Enviando…' : 'Enviar'}</button>
          </div>
        </Sheet>
      ) : null}
    </>
  );
};

export const Reviews = () => (
  <StaffGate role="owner">
    {({ business }) => <Page title="Gerenciar Avaliações" sub={business.name}><List businessId={business.id} /></Page>}
  </StaffGate>
);
