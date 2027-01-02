// Editar Perfil e Suporte: iguais ao EditProfileScreen e SupportScreen do app.
import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword, updateProfile, verifyBeforeUpdateEmail } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { useAuth, type Profile } from '../auth';
import { MI, Spinner, toast } from '../components/ui';
import { openSupportChat, useSupportUnread } from '../lib/chat';
import {
  EMAIL_ERROR, fakeTeamName, friendlyError, PASSWORD_ERROR, PHONE_ERROR, TEAM_NAME_ERROR, validEmail, validPassword, validPhone,
} from '../lib/format';
import { useImage } from '../lib/images';
import { pickFile, prepareImage, uploadBlob } from '../lib/upload';

const authError = (e: unknown) => {
  const c = (e as { code?: string })?.code || '';
  if (c.startsWith('storage/')) return `Não foi possível enviar a foto (${c.replace('storage/', '')}). Tente de novo.`;
  if (c.includes('wrong-password') || c.includes('invalid-credential')) return 'Senha atual incorreta.';
  if (c.includes('weak-password')) return PASSWORD_ERROR;
  if (c.includes('requires-recent-login')) return 'Por segurança, saia e entre de novo antes de fazer essa alteração.';
  if (c.includes('email-already-in-use')) return 'Esse e-mail já está em uso em outra conta.';
  if (c.includes('invalid-email')) return 'E-mail inválido.';
  if (c.includes('too-many-requests')) return 'Muitas tentativas. Espere alguns minutos e tente de novo.';
  return 'Não foi possível salvar. Tente de novo.';
};

const Back = ({ to }: { to: string }) => {
  const nav = useNavigate();
  return <button aria-label="Voltar" onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav(to))}><MI n="arrow-back" /></button>;
};

/** Espera a conta carregar: os campos nascem preenchidos, e salvar nunca apaga o telefone. */
export const EditProfile = () => {
  const { user, profile, ready } = useAuth();
  if (!ready) return <Spinner />;
  if (!user || !profile) return <Navigate to="/entrar?volta=%2Feditar-perfil" replace />;
  return <EditForm key={user.uid} profile={profile} />;
};

const EditForm = ({ profile }: { profile: Profile }) => {
  const { refreshProfile } = useAuth();
  const nav = useNavigate();
  const [name, setName] = useState(profile.name || '');
  const [phone, setPhone] = useState(profile.phone || '');
  const [email, setEmail] = useState(profile.email || '');
  const [current, setCurrent] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [newPhoto, setNewPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // profissional: a foto que aparece para os clientes e no perfil dele e a do cadastro de profissional
  const proId = profile.userType === 'professional' ? profile.professionalId : undefined;
  const [proImage, setProImage] = useState<string | null>(null);
  useEffect(() => {
    if (!proId) return;
    getDoc(doc(db, 'professionals', proId)).then((s) => setProImage((s.get('image') as string) || null)).catch(() => undefined);
  }, [proId]);
  const savedPhoto = useImage(proImage || profile.photoURL || null);
  const back = profile.userType === 'owner' ? '/negocio' : profile.userType === 'professional' ? '/meu-perfil' : '/conta';

  const choose = async () => {
    const f = await pickFile('image/*');
    if (!f) return;
    try {
      const blob = await prepareImage(f, { maxW: 512, maxH: 512, crop: 1 });
      setNewPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Não foi possível abrir essa imagem.');
    }
  };

  const save = async () => {
    const u = auth.currentUser;
    if (!u) return;
    if (!name.trim()) return toast('Informe seu nome.');
    if (name.trim() !== profile.name && profile.role !== 'admin' && fakeTeamName(name)) return toast(TEAM_NAME_ERROR);
    if (phone.trim() && !validPhone(phone)) return toast(PHONE_ERROR);
    if (!validEmail(email)) return toast(EMAIL_ERROR);
    const emailChanged = email.trim().toLowerCase() !== (u.email || '').toLowerCase();
    if (pw || pw2) {
      if (!validPassword(pw)) return toast(PASSWORD_ERROR);
      if (pw !== pw2) return toast('As senhas não conferem.');
    }
    if ((pw || emailChanged) && !current) return toast('Por favor, insira sua senha atual para mudar o e-mail ou a senha.');
    setBusy(true);
    try {
      let photoURL: string | undefined;
      if (newPhoto) photoURL = (await uploadBlob(`users/${u.uid}/avatar`, newPhoto.blob, 'image/jpeg')).url;
      await updateProfile(u, { displayName: name.trim(), ...(photoURL ? { photoURL } : {}) });
      await updateDoc(doc(db, 'users', u.uid), { name: name.trim(), phone: phone.trim(), ...(photoURL ? { photoURL } : {}) });
      if (photoURL && proId) await updateDoc(doc(db, 'professionals', proId), { image: photoURL, updatedAt: serverTimestamp() });
      let msg = 'Perfil atualizado com sucesso!';
      if (pw || emailChanged) {
        await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email || '', current));
        if (pw) await updatePassword(u, pw);
        if (emailChanged) {
          await verifyBeforeUpdateEmail(u, email.trim());
          msg = `Perfil salvo. Enviamos um link para ${email.trim()}: o e-mail só muda depois que você confirmar.`;
        }
      }
      await refreshProfile();
      toast(msg);
      setTimeout(() => nav(back), emailChanged ? 2500 : 600);
    } catch (e) {
      toast(authError(e));
    } finally {
      setBusy(false);
    }
  };

  const shown = newPhoto?.url || savedPhoto;
  return (
    <>
      <div className="screen-header" style={{ background: '#fff' }}><Back to={back} /><h1>Editar Perfil</h1></div>
      <div className="form-page">
        <div style={{ textAlign: 'center', margin: '6px 0 16px' }}>
          <button className="pro-av" onClick={choose} aria-label="Trocar foto" style={{ margin: '0 auto' }}>
            {shown ? <img src={shown} alt="" /> : <span>{(name || '?').charAt(0).toUpperCase()}</span>}
            <i className="cam"><MI n="photo-camera" size={16} /></i>
          </button>
          <button className="link-btn" onClick={choose} style={{ marginTop: 8 }}>Trocar foto</button>
        </div>
        <label className="field"><span>Nome</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome" autoComplete="name" /></label>
        <label className="field"><span>Telefone</span><input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(00) 00000-0000" inputMode="tel" autoComplete="tel" /></label>
        <label className="field"><span>E-mail</span><input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail" type="email" autoCapitalize="none" autoComplete="email" /></label>
        <h2 className="form-title">Trocar senha</h2>
        <label className="field"><span>Senha atual (para mudar e-mail ou senha)</span><input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" /></label>
        <label className="field"><span>Nova senha</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></label>
        <label className="field"><span>Confirmar nova senha</span><input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></label>
        <div className="save-bar"><button className="btn block" disabled={busy} onClick={save}>{busy ? 'Salvando…' : 'Salvar Alterações'}</button></div>
      </div>
    </>
  );
};

const TOPICS = [
  ['account', 'Problemas com a conta', 'account-circle', 'Login, senha, dados pessoais'],
  ['booking', 'Agendamentos', 'event', 'Problemas com reservas e horários'],
  ['payment', 'Pagamentos', 'payment', 'Cobranças, reembolsos, cartões'],
  ['technical', 'Problemas técnicos', 'build', 'Erros no app, travamentos'],
  ['other', 'Outros assuntos', 'help-outline', 'Sugestões, reclamações gerais'],
];
const SUPPORT_EMAIL = 'agendmy@gmail.com';

export const Support = () => {
  const { profile } = useAuth();
  const nav = useNavigate();
  const [opening, setOpening] = useState(false);
  // dono, cliente e profissional conversam com o suporte; o admin e o proprio suporte
  const canChat = !!profile && profile.role !== 'admin';
  const unread = useSupportUnread(canChat ? profile.uid : undefined);
  const chat = async () => {
    if (!profile) return;
    setOpening(true);
    try {
      const biz = profile.businessId ? await getDoc(doc(db, 'businesses', profile.businessId)).catch(() => null) : null;
      nav(`/mensagens/${await openSupportChat({ target: profile.uid, businessId: profile.businessId, businessName: biz?.get('name') as string | undefined })}`);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setOpening(false);
    }
  };
  const [topic, setTopic] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const back = profile?.userType === 'owner' ? '/negocio' : profile?.userType === 'professional' ? '/meu-perfil' : '/conta';
  const send = () => {
    if (!topic) return toast('Por favor, selecione um tópico para sua mensagem.');
    if (!msg.trim()) return toast('Por favor, escreva sua mensagem.');
    const subject = TOPICS.find((t) => t[0] === topic)?.[1] || 'Solicitação de Suporte - AGENDMY';
    const body = `${msg.trim()}${profile ? `\n\n---\n${profile.name} (${profile.email})` : ''}`;
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    toast('O aplicativo de e-mail foi aberto com sua mensagem. Complete o envio por lá.');
  };
  return (
    <>
      <div className="screen-header" style={{ background: '#fff' }}><Back to={back} /><h1>Suporte</h1></div>
      <div className="form-page">
        {canChat ? (
          <button className="btn block" style={{ gap: 8, marginBottom: 20 }} disabled={opening} onClick={chat}><MI n="support-agent" size={20} /> {opening ? 'Abrindo…' : 'Conversar com o suporte'}{unread ? <span className="menu-badge" style={{ background: '#fff', color: 'var(--primary)' }}>{unread > 99 ? '99+' : unread}</span> : null}</button>
        ) : null}
        <h2 className="form-title" style={{ marginTop: 0 }}>Como podemos ajudar?</h2>
        <p className="hint" style={{ marginBottom: 12, fontSize: 14 }}>Selecione um tópico abaixo ou entre em contato diretamente conosco.</p>
        <div className="topics">
          {TOPICS.map(([id, title, icon, desc]) => (
            <button key={id} className={`topic${topic === id ? ' on' : ''}`} onClick={() => setTopic(id)}>
              <MI n={icon} size={32} />
              <b>{title}</b>
              <small>{desc}</small>
            </button>
          ))}
        </div>
        {topic ? (
          <>
            <label className="field" style={{ marginTop: 14 }}><span>Descreva seu problema:</span><textarea rows={5} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Digite sua mensagem aqui..." /></label>
            <button className="btn block" onClick={send}>Enviar Mensagem</button>
          </>
        ) : null}
        <h2 className="form-title">Outras formas de contato</h2>
        <a className="menu-item" href={`mailto:${SUPPORT_EMAIL}`} style={{ borderRadius: 12, background: '#fff' }}>
          <MI n="email" /><span className="tx">E-mail<small>{SUPPORT_EMAIL}</small></span><MI n="chevron-right" className="chev" />
        </a>
      </div>
    </>
  );
};
