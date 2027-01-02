// Mensagens: lista (ChatManagementScreen / ChatListScreen) e conversa (ChatScreen) do app.
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { clearUnread, deleteMsg, isMySupportChat, isSupportChat, msgDate, saveMyName, sendMsg, userName, watchChat, watchChats, watchMessages, type Chat, type ChatMsg } from '../lib/chat';
import { BackButton, MI, Spinner, toast } from '../components/ui';
import { friendlyError } from '../lib/format';

const useName = (uid?: string, fallback = '') => {
  const [n, setN] = useState('');
  useEffect(() => {
    setN('');
    if (uid) userName(uid).then((x) => x && setN(x));
  }, [uid]);
  return n || fallback;
};

export const ChatRow = ({ c, me, isClient }: { c: Chat; me: string; isClient: boolean }) => {
  const mySupport = isMySupportChat(c.id, me);
  const support = isSupportChat(c.id);
  const other = support ? c.ownerId : (c.participants || []).find((p) => p !== me);
  const userLabel = useName(support && !mySupport ? other : undefined, isClient && !support ? c.businessName || 'Estabelecimento' : c.names?.[other || ''] || 'Cliente');
  const name = mySupport ? 'Suporte AgendMy' : support ? [userLabel, c.businessName].filter(Boolean).join(' - ') : isClient ? c.businessName || userLabel : userLabel;
  const unread = Number((c.unread || {})[me] || 0);
  const d = msgDate(c.lastMessage?.createdAt) || msgDate(c.updatedAt);
  return (
    <Link to={`/mensagens/${c.id}`} className={`conv${unread ? ' unread' : ''}`}>
      <span className="conv-av"><MI n={support ? 'support-agent' : isClient ? 'store' : 'person'} /></span>
      <span className="conv-info">
        <span className="conv-top"><b>{name}</b><small>{d ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : ''}</small></span>
        <span className="conv-bottom"><span className="last">{c.lastMessage?.text || 'Nenhuma mensagem ainda'}</span>{unread ? <span className="menu-badge">{unread > 99 ? '99+' : unread}</span> : null}</span>
      </span>
    </Link>
  );
};

export const ChatList = () => {
  const { user, profile, ready } = useAuth();
  const [list, setList] = useState<Chat[] | null>(null);
  useEffect(() => (user ? watchChats(user.uid, setList) : undefined), [user]);
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/entrar?volta=%2Fmensagens" replace />;
  const isClient = profile?.userType !== 'owner' && profile?.userType !== 'professional';
  const sorted = (list || [])
    .filter((c) => isClient || c.ownerId === user.uid || c.businessId || isSupportChat(c.id))
    .sort((a, b) => (msgDate(b.lastMessage?.createdAt || b.updatedAt)?.getTime() || 0) - (msgDate(a.lastMessage?.createdAt || a.updatedAt)?.getTime() || 0));
  return (
    <>
      <div className="screen-header" style={{ background: '#fff' }}>
        <BackButton className="" fallback={isClient ? '/conta' : '/negocio'} />
        <h1 style={{ textAlign: 'center' }}>Mensagens</h1>
        <span style={{ width: 24 }} />
      </div>
      {list === null ? <Spinner text="Carregando conversas..." /> : !sorted.length ? (
        <div className="empty" style={{ paddingTop: 60 }}>
          <MI n="chat" size={64} color="var(--light-gray)" />
          <h3 style={{ marginTop: 16 }}>Nenhuma conversa ainda</h3>
          <p>{isClient ? 'Para falar com um estabelecimento, toque em "Mensagem" na página dele.' : 'As conversas com seus clientes aparecerão aqui quando eles enviarem mensagens.'}</p>
        </div>
      ) : <div>{sorted.map((c) => <ChatRow key={c.id} c={c} me={user.uid} isClient={isClient} />)}</div>}
    </>
  );
};

export const ChatRoom = () => {
  const { id = '' } = useParams();
  const { user, profile, ready } = useAuth();
  const nav = useNavigate();
  const [chat, setChat] = useState<Chat | null | undefined>(undefined);
  const [msgs, setMsgs] = useState<ChatMsg[] | null>(null);
  const [text, setText] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const support = isSupportChat(id);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => watchChat(id, setChat), [id]);
  useEffect(() => watchMessages(id, setMsgs), [id]);
  useEffect(() => {
    if (user && chat && Number((chat.unread || {})[user.uid] || 0) > 0) clearUnread(id, user.uid);
  }, [chat, user, id]);
  const myName = profile?.name;
  useEffect(() => {
    if (user && chat && myName && !support) saveMyName(chat, user.uid, myName);
  }, [chat, user, myName, support]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [msgs]);

  const isClient = profile?.userType !== 'owner' && profile?.userType !== 'professional';
  const mySupport = isMySupportChat(id, user?.uid);
  const other = !chat ? undefined : support ? chat.ownerId : (chat.participants || []).find((p) => p !== user?.uid);
  const otherName = useName(support && !mySupport ? other : undefined, isClient && !support ? chat?.businessName || 'Estabelecimento' : chat?.names?.[other || ''] || 'Cliente');
  const title = mySupport ? 'Suporte AgendMy' : isClient && !support ? chat?.businessName || otherName : otherName;
  const subtitle = mySupport ? 'Fale direto com a nossa equipe' : support ? ['Suporte', chat?.businessName].filter(Boolean).join(' - ') : isClient ? 'Estabelecimento' : 'Cliente';

  if (!ready) return <Spinner />;
  if (!user) return <Navigate to={`/entrar?volta=${encodeURIComponent(`/mensagens/${id}`)}`} replace />;
  if (chat === null) return <div className="empty" style={{ paddingTop: 80 }}><h3>Conversa não encontrada</h3><Link to="/mensagens" className="btn">Voltar</Link></div>;

  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setBusy(true);
    try {
      await sendMsg(id, user.uid, t);
      setText('');
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const del = async (mid: string) => {
    if (!window.confirm('Excluir esta mensagem?')) return;
    try {
      await deleteMsg(id, mid);
      setSel(null);
    } catch {
      toast('Não foi possível excluir a mensagem.');
    }
  };

  return (
    <div className="chat-page">
      <div className="screen-header" style={{ background: '#fff', paddingTop: 'calc(var(--safe-top) + 12px)', paddingBottom: 12 }}>
        <button aria-label="Voltar" onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav('/mensagens'))}><MI n="arrow-back" /></button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ fontSize: 18, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</h1>
          <div style={{ fontSize: 14, color: 'var(--light-text)' }}>{subtitle}</div>
        </div>
        {isClient && !support && chat?.businessId ? <Link to={`/e/${chat.businessId}`} aria-label="Ver estabelecimento"><MI n="store" color="var(--primary)" /></Link> : null}
      </div>
      {mySupport ? <div className="notice">O suporte nunca pede a sua senha.</div> : null}
      <div className="msgs" onClick={() => setSel(null)}>
        {msgs === null ? <Spinner /> : !msgs.length ? <p className="empty-text">Envie a primeira mensagem.</p> : msgs.map((m) => {
          const mine = m.senderId === user.uid;
          const d = msgDate(m.createdAt);
          return (
            <div key={m.id} className={`msg ${mine ? 'mine' : 'theirs'}`}
              onContextMenu={(e) => { if (mine) { e.preventDefault(); setSel(m.id); } }}
              onClick={(e) => { if (mine) { e.stopPropagation(); setSel(sel === m.id ? null : m.id); } }}>
              {mine && sel === m.id ? <button className="msg-del" aria-label="Excluir" onClick={(e) => { e.stopPropagation(); del(m.id); }}><MI n="delete" size={20} /></button> : null}
              <span>
                <span className="msg-text">{m.text}</span>
                <span className="msg-time">{(d || new Date()).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
              </span>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <div className="msg-input">
        <textarea rows={1} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Digite sua mensagem..."
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); } }} />
        <button className={text.trim() ? 'on' : ''} disabled={!text.trim() || busy} aria-label="Enviar" onClick={send}><MI n="send" size={20} /></button>
      </div>
    </div>
  );
};
