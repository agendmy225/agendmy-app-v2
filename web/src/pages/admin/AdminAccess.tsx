// Painel Admin: ficha do estabelecimento, login das pessoas e conversas de suporte.
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { doc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { db } from '../../firebase';
import { useAuth } from '../../auth';
import { MI, Sheet, Spinner, toast } from '../../components/ui';
import { updateBiz } from '../../lib/admin';
import { startManaging } from '../../lib/adminView';
import { accountError, changeEmail, changePassword, getAccount, randomPassword, type AccountInfo } from '../../lib/accounts';
import { isSupportChat, msgDate, openSupportChat, supportKind, watchChats, type Chat, type SupportKind } from '../../lib/chat';
import { featuredModeOf, isFeatured, setFeaturedMode, type FeaturedMode } from '../../lib/featured';
import { friendlyError, plural, ratingText, reviewsText } from '../../lib/format';
import { subscriptionView } from '../../lib/subscription';
import type { Business } from '../../lib/types';
import { ChatRow } from '../Chat';
import { AdminGate, Header } from './Admin';
import { AgendmyRatingCard } from './AgendmyRatingCard';

const when = (s: string | null) => (s ? new Date(s).toLocaleDateString('pt-BR') : 'nunca');

// ---------------- Login (e-mail e senha) ----------------
const LoginCard = ({ uid, name, locked, businessId, businessName }: { uid: string; name: string; locked?: boolean; businessId?: string; businessName?: string }) => {
  const { resetPassword } = useAuth();
  const nav = useNavigate();
  const [acc, setAcc] = useState<AccountInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'email' | 'senha' | null>(null);
  const [value, setValue] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setErr(null);
    getAccount(uid).then(setAcc).catch((e) => setErr(accountError(e)));
  }, [uid]);
  useEffect(load, [load]);

  const open = (s: 'email' | 'senha') => {
    setValue(s === 'email' ? acc?.email || '' : randomPassword());
    setDone(false);
    setSheet(s);
  };
  const close = () => {
    if (busy) return;
    setSheet(null);
    setValue('');
  };
  const run = async (fn: () => Promise<void>, onError: (e: unknown) => string) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast(onError(e));
    } finally {
      setBusy(false);
    }
  };
  const saveEmail = () => run(async () => {
    const r = await changeEmail(uid, value.trim());
    setAcc((a) => (a ? { ...a, email: r.email } : a));
    setSheet(null);
    toast('E-mail de acesso trocado.');
  }, accountError);
  const savePassword = () => {
    if (value.length < 8) return toast('A senha precisa ter pelo menos 8 caracteres.');
    run(async () => {
      await changePassword(uid, value);
      setDone(true);
    }, accountError);
  };
  const sendLink = () => {
    if (!acc?.email || !window.confirm(`Enviar para ${acc.email} o link de criar uma senha nova?`)) return;
    run(async () => {
      await resetPassword(acc.email);
      toast('Link enviado por e-mail.');
    }, friendlyError);
  };
  const copy = () => navigator.clipboard.writeText(`AgendMy\nLogin: ${acc?.email || ''}\nSenha: ${value}`).then(() => toast('Copiado.'), () => toast('Não foi possível copiar.'));
  const message = () => run(async () => nav(`/mensagens/${await openSupportChat({ target: uid, businessId, businessName })}`), friendlyError);

  return (
    <div className="white-box">
      {err ? (
        <p className="hint">{err} <button className="link-btn" onClick={load}>Tentar de novo</button></p>
      ) : !acc ? <Spinner /> : (
        <>
          <div className="rep-line"><span>Nome</span><b className="ell">{name || 'Sem nome'}</b></div>
          <div className="rep-line"><span>Login</span><b style={{ overflowWrap: 'anywhere', textAlign: 'right' }}>{acc.email || 'Sem e-mail'}</b></div>
          <div className="rep-line"><span>Senha</span><b>Protegida</b></div>
          <div className="rep-line" style={{ borderBottom: 0 }}><span>Último acesso</span><b>{when(acc.lastLogin)}</b></div>
          {locked ? <p className="hint">Conta de administrador: o login só muda em Editar Perfil.</p> : (
            <>
              <p className="hint">A senha atual não aparece para ninguém, nem para o AgendMy. Para ajudar, crie uma senha nova e passe para a pessoa.</p>
              <div className="adm-actions">
                <button disabled={busy} onClick={() => open('senha')}>Criar senha nova</button>
                <button disabled={busy || !acc.email} onClick={sendLink}>Enviar link por e-mail</button>
                <button disabled={busy} onClick={() => open('email')}>Trocar e-mail</button>
                <button disabled={busy} onClick={message}>Enviar mensagem</button>
              </div>
            </>
          )}
        </>
      )}
      {sheet === 'email' ? (
        <Sheet onClose={close} label="Trocar e-mail">
          <h2>Trocar e-mail de acesso</h2>
          <label className="field"><span>Novo e-mail</span><input type="email" inputMode="email" autoCapitalize="none" value={value} onChange={(e) => setValue(e.target.value)} /></label>
          <p className="hint">Confirme antes que quem pediu é o dono da conta. A pessoa passa a entrar com este e-mail na mesma hora; a senha continua a mesma.</p>
          <div className="actions">
            <button className="btn ghost" disabled={busy} onClick={close}>Cancelar</button>
            <button className="btn" disabled={busy || !value.trim() || value.trim() === acc?.email} onClick={saveEmail}>{busy ? 'Salvando…' : 'Trocar'}</button>
          </div>
        </Sheet>
      ) : null}
      {sheet === 'senha' ? (
        <Sheet onClose={close} label="Criar senha nova">
          <h2>{done ? 'Senha criada' : 'Criar senha nova'}</h2>
          {done ? (
            <>
              <div className="rep-line"><span>Login</span><b style={{ overflowWrap: 'anywhere', textAlign: 'right' }}>{acc?.email}</b></div>
              <div className="rep-line" style={{ borderBottom: 0 }}><span>Senha</span><b>{value}</b></div>
              <p className="hint">Anote ou copie agora: depois de fechar, ela não aparece mais. Peça para a pessoa trocar em Editar Perfil.</p>
              <div className="actions">
                <button className="btn ghost" onClick={copy}>Copiar</button>
                <button className="btn" onClick={close}>Fechar</button>
              </div>
            </>
          ) : (
            <>
              <label className="field"><span>Senha nova (pelo menos 8 caracteres)</span><input value={value} autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={(e) => setValue(e.target.value)} /></label>
              <p className="hint">Confirme antes que quem pediu é o dono da conta. A senha antiga para de funcionar e os aparelhos conectados terão que entrar de novo.</p>
              <div className="actions">
                <button className="btn ghost" disabled={busy} onClick={close}>Cancelar</button>
                <button className="btn" disabled={busy} onClick={savePassword}>{busy ? 'Salvando…' : 'Criar senha'}</button>
              </div>
            </>
          )}
        </Sheet>
      ) : null}
    </div>
  );
};

interface UserDoc { name: string; userType?: string; businessId?: string; admin: boolean }
const useUserDoc = (uid?: string) => {
  const [u, setU] = useState<UserDoc | null | undefined>(undefined);
  useEffect(() => {
    if (!uid) return;
    setU(undefined);
    return onSnapshot(doc(db, 'users', uid), (s) => setU(s.exists()
      ? { name: s.get('name') || s.get('displayName') || '', userType: s.get('userType'), businessId: s.get('businessId') || undefined, admin: s.get('role') === 'admin' }
      : null), () => setU(null));
  }, [uid]);
  return u;
};

// ---------------- Ficha da pessoa ----------------
const TYPE: Record<string, string> = { owner: 'Proprietário', client: 'Cliente', professional: 'Profissional' };
const UserBody = ({ uid }: { uid: string }) => {
  const u = useUserDoc(uid);
  if (u === undefined) return <Spinner />;
  return (
    <>
      <Header icon="person" title={u?.name || 'Usuário'} sub={TYPE[u?.userType || ''] || 'Sem tipo'} back="/admin/usuarios" />
      <div style={{ padding: '4px 16px 24px' }}>
        <h3 className="sub-h">Login</h3>
        <LoginCard uid={uid} name={u?.name || ''} locked={u?.admin} businessId={u?.userType === 'owner' ? u.businessId : undefined} />
        {u?.userType === 'owner' && u.businessId ? (
          <Link to={`/admin/estabelecimentos/${u.businessId}`} className="adm-item" style={{ marginTop: 12 }}>
            <span className="adm-ic"><MI n="store" size={22} color="var(--primary)" /></span>
            <span className="tx"><b>Estabelecimento</b><small>Editar, destacar e ver avaliações</small></span>
            <MI n="chevron-right" color="var(--light-text)" />
          </Link>
        ) : null}
      </div>
    </>
  );
};
export const AdminUserPage = () => {
  const { uid = '' } = useParams();
  return <AdminGate><UserBody uid={uid} /></AdminGate>;
};

// ---------------- Ficha do estabelecimento ----------------
const FMODES: [FeaturedMode, string][] = [['auto', 'Automático'], ['on', 'Colocar'], ['off', 'Tirar']];
const BusinessBody = ({ id }: { id: string }) => {
  const nav = useNavigate();
  const [b, setB] = useState<Business | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => onSnapshot(doc(db, 'businesses', id), (s) => setB(s.exists() ? ({ id: s.id, ...s.data() } as Business) : null), () => setB(null)), [id]);
  const owner = useUserDoc(b?.ownerId);
  if (b === undefined) return <Spinner />;
  if (!b) return <div className="empty" style={{ paddingTop: 80 }}><h3>Estabelecimento não encontrado</h3><Link to="/admin/estabelecimentos" className="btn">Voltar</Link></div>;

  const active = b.active === true;
  const mode = featuredModeOf(b);
  const sub = subscriptionView(b as unknown as Record<string, unknown>);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const manage = (to: string) => {
    startManaging({ id: b.id, name: b.name });
    nav(to);
  };
  const toggle = () => {
    if (window.confirm(`Deseja ${active ? 'desativar' : 'ativar'} o estabelecimento "${b.name}"?`)) run(() => updateBiz(b.id, { active: !active, updatedAt: serverTimestamp() }));
  };
  const edits: [string, string, string, string][] = [
    ['dashboard', 'Abrir como o dono', 'Meu Negócio completo, com todas as telas', '/negocio'],
    ['store', 'Dados e endereço', 'Nome, categoria, contato e mapa', '/negocio/config/dados'],
    ['photo-library', 'Logo, capa e fotos', 'O que os clientes veem', '/negocio/config/fotos'],
    ['content-cut', 'Serviços e promoções', 'Preços, duração e descontos', '/negocio/servicos'],
    ['event', 'Agendamentos', 'Agenda do estabelecimento', '/painel'],
  ];
  return (
    <>
      <Header icon="store" title={b.name || 'Sem nome'} sub={[b.city, b.state].filter(Boolean).join(' - ') || 'Sem cidade'} back="/admin/estabelecimentos" />
      <div style={{ padding: '4px 16px 24px' }}>
        <h3 className="sub-h">Página do proprietário</h3>
        {edits.map(([icon, label, desc, to]) => (
          <button key={to} className="adm-item" style={{ width: '100%', textAlign: 'left' }} onClick={() => manage(to)}>
            <span className="adm-ic"><MI n={icon} size={22} color="var(--primary)" /></span>
            <span className="tx"><b>{label}</b><small>{desc}</small></span>
            <MI n="chevron-right" color="var(--light-text)" />
          </button>
        ))}
        <Link to={`/e/${b.id}`} className="link-btn">Ver a página como o cliente vê</Link>

        <h3 className="sub-h">Destaques da tela inicial</h3>
        <div className="white-box">
          <b>{isFeatured(b) ? 'Está nos destaques' : 'Fora dos destaques'}</b>
          <div className="seal-modes">
            {FMODES.map(([m, l]) => <button key={m} className={mode === m ? 'on' : ''} disabled={busy} onClick={() => mode !== m && run(() => setFeaturedMode(b.id, m))}>{l}</button>)}
          </div>
          <p className="hint" style={{ marginTop: 8 }}>No automático, ele aparece quando tem o selo (nota 4,7 ou mais, mais de 50 agendamentos, 10 avaliações ou mais e pagamento em dia). Promoção não conta. {!active ? 'Estabelecimento desativado não aparece na tela inicial.' : ''}</p>
        </div>

        <h3 className="sub-h">Nota AgendMy</h3>
        <AgendmyRatingCard b={b} />

        <h3 className="sub-h">Avaliações e selo</h3>
        <Link to={`/admin/avaliacoes?loja=${b.id}`} className="adm-item">
          <span className="adm-ic"><MI n="star-rate" size={22} color="var(--primary)" /></span>
          <span className="tx"><b>Avaliações dos clientes</b><small>{b.reviewCount ? `Nota ${ratingText(b.rating)} em ${reviewsText(b.reviewCount)}` : 'Nenhuma avaliação no ar'}</small></span>
          <MI n="chevron-right" color="var(--light-text)" />
        </Link>
        <Link to="/admin/selo" className="adm-item">
          <span className="adm-ic"><MI n="verified" size={22} color="var(--primary)" /></span>
          <span className="tx"><b>Selo AgendMy</b><small>{b.recommended ? 'Tem o selo' : 'Sem o selo'}</small></span>
          <MI n="chevron-right" color="var(--light-text)" />
        </Link>

        <h3 className="sub-h">Login do dono</h3>
        {b.ownerId && owner !== undefined
          ? <LoginCard uid={b.ownerId} name={owner?.name || ''} locked={owner?.admin} businessId={b.id} businessName={b.name} />
          : b.ownerId ? <Spinner /> : <p className="hint">Este estabelecimento não tem dono ligado.</p>}

        <h3 className="sub-h">Situação</h3>
        <div className="white-box">
          <div className="rep-line"><span>Mensalidade</span><b style={{ color: sub.color }}>{sub.label}</b></div>
          <div className="rep-line" style={{ borderBottom: 0 }}><span>Estabelecimento</span><b style={{ color: active ? 'var(--success)' : 'var(--error)' }}>{active ? 'Ativo' : 'Inativo'}</b></div>
          <div className="adm-actions"><button disabled={busy} onClick={toggle}>{active ? 'Desativar' : 'Ativar'}</button></div>
        </div>
      </div>
    </>
  );
};
export const AdminBusiness = () => {
  const { id = '' } = useParams();
  return <AdminGate><BusinessBody id={id} /></AdminGate>;
};

// ---------------- Suporte ----------------
const SUPPORT_TABS: [SupportKind, string, string][] = [
  ['client', 'clientes', 'Clientes'],
  ['owner', 'donos', 'Donos'],
  ['professional', 'profissionais', 'Profissionais'],
];

export const AdminSupport = () => {
  const { user } = useAuth();
  const [list, setList] = useState<Chat[] | null>(null);
  useEffect(() => (user ? watchChats(user.uid, (l) => setList(l.filter((c) => isSupportChat(c.id)))) : undefined), [user]);
  // a aba fica no endereco: ao voltar de uma conversa, continua na mesma
  const [params, setParams] = useSearchParams();
  const tab = SUPPORT_TABS.find((t) => t[1] === params.get('aba'))?.[0] || 'client';
  const [kinds, setKinds] = useState<Record<string, SupportKind>>({});
  useEffect(() => {
    let on = true;
    const ids = [...new Set((list || []).map((c) => c.ownerId || ''))].filter(Boolean);
    if (list) Promise.all(ids.map(async (id) => [id, await supportKind(id)] as const)).then((r) => on && setKinds(Object.fromEntries(r)));
    return () => { on = false; };
  }, [list]);
  const loading = !list || list.some((c) => c.ownerId && !kinds[c.ownerId]);
  const isNew = (c: Chat) => !!user && Number((c.unread || {})[user.uid]) > 0;
  const of = (k: SupportKind) => (list || []).filter((c) => (kinds[c.ownerId || ''] || 'client') === k);
  const shown = of(tab);
  const time = (c: Chat) => msgDate(c.lastMessage?.createdAt || c.updatedAt)?.getTime() || 0;
  const unread = (list || []).filter(isNew).length;
  return (
    <AdminGate>
      <Header icon="support-agent" title="Suporte" sub={unread ? `${plural(unread, 'conversa')} com mensagem nova` : 'Donos, clientes e profissionais'} />
      <div className="tabs2" role="tablist">
        {SUPPORT_TABS.map(([k, slug, label]) => {
          const n = loading ? 0 : of(k).filter(isNew).length;
          return (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setParams({ aba: slug }, { replace: true })}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>{label}{n ? <span className="menu-badge">{n > 99 ? '99+' : n}</span> : null}</span>
            </button>
          );
        })}
      </div>
      {tab === 'owner' ? <p className="hint" style={{ display: 'block', padding: '12px 16px' }}>Para começar uma conversa, abra o <Link className="link-btn" style={{ display: 'inline' }} to="/admin/estabelecimentos">estabelecimento</Link> e toque em Enviar mensagem.</p> : null}
      {loading || !user ? <Spinner /> : !shown.length ? <p className="empty-text">Nenhuma conversa ainda.</p>
        : [...shown].sort((a, b) => time(b) - time(a)).map((c) => <ChatRow key={c.id} c={c} me={user.uid} isClient={false} />)}
    </AdminGate>
  );
};
