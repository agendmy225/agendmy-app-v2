// Comunicados: igual ao AnnouncementsScreen do app.
import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { useAnnouncements, type Ann } from '../lib/announcements';
import { MI, Spinner } from '../components/ui';

const p2 = (n: number) => String(n).padStart(2, '0');
const fdt = (d: Date | null) => (d ? `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} às ${p2(d.getHours())}:${p2(d.getMinutes())}` : '');

export const Announcements = () => {
  const { user, ready } = useAuth();
  const nav = useNavigate();
  const { list, loaded, isUnread, markAllSeen } = useAnnouncements();
  const [newIds, setNewIds] = useState<Set<string> | null>(null);
  const [sel, setSel] = useState<Ann | null>(null);
  useEffect(() => {
    if (loaded && newIds === null) {
      setNewIds(new Set(list.filter(isUnread).map((a) => a.id)));
      markAllSeen();
    }
  }, [loaded, newIds, list, isUnread, markAllSeen]);
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/entrar?volta=%2Fcomunicados" replace />;
  return (
    <>
      <header className="ann-header">
        <button className="ann-back" aria-label="Voltar" onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav('/'))}><MI n="arrow-back" size={26} /></button>
        <MI n="campaign" size={30} />
        <h1>Comunicados</h1>
        <p>Novidades e avisos do AgendMy</p>
      </header>
      {!loaded ? <Spinner /> : !list.length ? (
        <div className="empty" style={{ paddingTop: 60 }}>
          <MI n="notifications-none" size={56} color="var(--light-text)" />
          <h3 style={{ marginTop: 12 }}>Nenhum comunicado por enquanto</h3>
          <p>Quando o AgendMy enviar novidades, elas aparecem aqui.</p>
        </div>
      ) : (
        <div style={{ padding: 16 }}>
          {list.map((a) => {
            const isNew = !!newIds?.has(a.id);
            return (
              <button key={a.id} className={`ann-card${isNew ? ' new' : ''}`} onClick={() => setSel(a)}>
                <span className="ann-top"><b>{a.title}</b>{isNew ? <span className="badge" style={{ background: 'var(--brand-red)' }}>Novo</span> : null}</span>
                <span className="ann-body">{a.body}</span>
                <span className="ann-bottom"><small>{fdt(a.createdAt)}</small><small className="more">Toque para ler tudo</small></span>
              </button>
            );
          })}
        </div>
      )}
      {sel ? (
        <div className="ann-overlay" onClick={() => setSel(null)} role="dialog" aria-label={sel.title}>
          <div className="ann-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ann-mh"><MI n="campaign" size={22} color="var(--primary)" /><b>{sel.title}</b></div>
            <small>{fdt(sel.createdAt)}</small>
            <div className="ann-mbody">{sel.body}</div>
            <button className="btn" style={{ width: '100%' }} onClick={() => setSel(null)}>Fechar</button>
          </div>
        </div>
      ) : null}
    </>
  );
};
