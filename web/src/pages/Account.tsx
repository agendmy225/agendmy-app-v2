// Meu Perfil: igual ao ProfileScreen do app.
import { useEffect, useState, type ReactNode } from 'react';
import { watchChats } from '../lib/chat';
import { useImage } from '../lib/images';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { useLeave } from '../lib/leave';
import { useInstall } from '../components/InstallBanner';
import { PushCard } from '../components/PushCard';
import { MI, Sheet } from '../components/ui';
import { IconIosShare } from '../components/icons';

export const InstallSteps = () => {
  const { canPrompt, installed, ios, prompt } = useInstall();
  if (installed) return <p>Você já está usando o AgendMy instalado.</p>;
  if (ios) {
    return (
      <ol className="steps-list">
        <li>Abra este site no <strong>Safari</strong>.</li>
        <li>Toque em <IconIosShare className="ios-share" /> <strong>Compartilhar</strong>, na barra de baixo.</li>
        <li>Escolha <strong>Adicionar à Tela de Início</strong> e toque em <strong>Adicionar</strong>.</li>
      </ol>
    );
  }
  if (canPrompt) return <button className="btn block" onClick={prompt}>Instalar AgendMy</button>;
  return (
    <ol className="steps-list">
      <li>Abra este site no <strong>Chrome</strong>.</li>
      <li>Toque nos <strong>três pontinhos</strong>, no canto de cima.</li>
      <li>Escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.</li>
    </ol>
  );
};

export const MenuItem = ({ icon, label, sub, onClick, to, badge }: {
  icon: string; label: string; sub?: string; onClick?: () => void; to?: string; badge?: number;
}) => {
  const inner = (
    <>
      <MI n={icon} />
      <span className="tx">{label}{sub ? <small>{sub}</small> : null}</span>
      {badge ? <span className="menu-badge">{badge > 99 ? '99+' : badge}</span> : null}
      <MI n="chevron-right" className="chev" />
    </>
  );
  return to ? <Link to={to} className="menu-item">{inner}</Link> : <button className="menu-item" onClick={onClick}>{inner}</button>;
};

/** Cabecalho + foto + nome (Meu Perfil). */
export const ProfileTop = ({ title = 'Meu Perfil', photo: photoIn, extra }: { title?: string; photo?: ReactNode; extra?: ReactNode }) => {
  const { profile } = useAuth();
  const url = useImage(profile?.photoURL || null);
  const photo = photoIn || (url ? <img src={url} alt="" /> : null);
  const ini = (profile?.name || '?').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return (
    <>
      <div className="screen-header"><h1>{title}</h1></div>
      <div className="profile-top">
        <div className="av">{photo || ini}</div>
        <div className="nm">{profile?.name || 'Usuário'}</div>
        <div className="em">{profile?.email}</div>
        {extra}
      </div>
    </>
  );
};

export const CommonMenu = () => {
  const [sheet, setSheet] = useState<'push' | 'install' | null>(null);
  return (
    <>
      <MenuItem icon="notifications" label="Notificações" sub="Avisos de agendamento neste celular" onClick={() => setSheet('push')} />
      <MenuItem icon="install-mobile" label="Instalar o AgendMy" sub="Ícone na tela do celular" onClick={() => setSheet('install')} />
      {sheet === 'push' ? (
        <Sheet onClose={() => setSheet(null)} label="Notificações"><h2>Notificações</h2><div style={{ margin: '0 -16px' }}><PushCard /></div></Sheet>
      ) : null}
      {sheet === 'install' ? (
        <Sheet onClose={() => setSheet(null)} label="Instalar"><h2>Instalar o AgendMy</h2><InstallSteps /></Sheet>
      ) : null}
    </>
  );
};

export const Footer = () => (
  <div className="app-footer">
    <b>AGENDMY</b><span>Versão web 1.0</span>
    <div className="legal-links"><Link to="/termos">Termos de Uso</Link><Link to="/privacidade">Política de Privacidade</Link></div>
  </div>
);

export const Account = () => {
  const { profile, user } = useAuth();
  const leave = useLeave();
  const [unread, setUnread] = useState(0);
  useEffect(() => (user ? watchChats(user.uid, (l) => setUnread(l.reduce((n, c) => n + (Number((c.unread || {})[user.uid]) > 0 ? 1 : 0), 0))) : undefined), [user]);
  if (!profile) {
    return (
      <>
        <div className="screen-header"><h1>Meu Perfil</h1></div>
        <div className="empty-box">
          <p>Entre para agendar e acompanhar seus horários.</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <Link to="/entrar?volta=%2Fconta" className="btn">Entrar</Link>
            <Link to="/cadastro?volta=%2Fconta" className="btn ghost">Cadastrar</Link>
          </div>
        </div>
        <div className="menu"><CommonMenu /></div>
        <Footer />
      </>
    );
  }
  return (
    <>
      <ProfileTop />
      <div className="menu">
        <MenuItem icon="edit" label="Editar Perfil" to="/editar-perfil" />
        <MenuItem icon="favorite" label="Favoritos" to="/favoritos" />
        <MenuItem icon="chat" label="Minhas Conversas" to="/mensagens" badge={unread} />
        <MenuItem icon="schedule" label="Meus Agendamentos" to="/agendamentos" />
        <MenuItem icon="help-outline" label="Suporte" sub="Fale direto com a nossa equipe" to="/suporte" />
        <CommonMenu />
      </div>
      <button className="logout-btn" onClick={leave}>Sair da Conta</button>
      <Footer />
    </>
  );
};
