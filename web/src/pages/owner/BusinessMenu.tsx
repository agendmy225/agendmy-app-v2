// Meu Negocio: igual ao BusinessHubScreen do app.
import { useEffect, useState } from 'react';
import { watchChats } from '../../lib/chat';
import { SubBannerView, subscriptionView } from '../../lib/subscription';
import { Link, useSearchParams } from 'react-router-dom';
import { StaffGate } from '../../components/StaffGate';
import { MI, Sheet } from '../../components/ui';
import { useAuth } from '../../auth';
import { useLeave } from '../../lib/leave';
import { useManaged } from '../../lib/adminView';
import { homeOffer, isHomeOnly } from '../../lib/homeService';
import { isPetShop } from '../../lib/petTransport';
import { PushCard } from '../../components/PushCard';
import { InstallSteps } from '../Account';
import { OverdueNotice } from '../../components/OverdueNotice';

const Item = ({ icon, label, sub, to, onClick, soon, out, badge, cls = '' }: { icon: string; label: string; sub?: string; to?: string; onClick?: () => void; soon?: boolean; out?: boolean; badge?: number; cls?: string }) => {
  const inner = (
    <>
      <MI n={icon} />
      <span className="tx">{label}{sub || soon ? <small>{soon ? 'Em breve no site (use o app por enquanto)' : sub}</small> : null}</span>
      {badge ? <span className="menu-badge">{badge > 99 ? '99+' : badge}</span> : null}
      {!out ? <MI n="chevron-right" className="chev" /> : null}
    </>
  );
  if (to) return <Link to={to} className={`hub-item ${cls}`}>{inner}</Link>;
  return <button className={`hub-item${out ? ' out' : ''}`} style={soon ? { opacity: 0.6 } : undefined} onClick={onClick} disabled={soon}>{inner}</button>;
};

export const BusinessMenu = () => {
  const [params] = useSearchParams();
  const { user, profile } = useAuth();
  const leave = useLeave();
  const [unread, setUnread] = useState(0);
  // admin dentro do negocio de um dono: as conversas e a conta continuam sendo as do proprio admin
  const managing = !!useManaged() && profile?.role === 'admin';
  useEffect(() => (user ? watchChats(user.uid, (l) => setUnread(l.reduce((n, c) => n + (Number((c.unread || {})[user.uid]) > 0 ? 1 : 0), 0))) : undefined), [user]);
  const [sheet, setSheet] = useState<'push' | 'install' | null>(null);
  return (
    <StaffGate role="owner">
      {({ business }) => {
        const missing = [!business.category && 'categoria', !(business.city && business.state) && 'cidade e estado', !business.address && !isHomeOnly(business) && 'endereço'].filter(Boolean) as string[];
        return (
          <>
            <header className="bar-header"><h1>Meu Negócio</h1><p>{business.name}</p></header>
            {params.get('novo') ? <div className="notice">Conta criada! Complete os dados do estabelecimento para ele aparecer para os clientes da sua cidade.</div> : null}
            <SubBannerView business={business as unknown as Record<string, unknown>} />
            <OverdueNotice businessId={business.id} />
            {missing.length ? <div className="notice">Falta preencher: {missing.join(', ')}. <Link className="link-btn" to="/negocio/config/dados">Preencher</Link></div> : null}
            <div className="hub">
              {profile?.role === 'admin' ? <Item icon="admin-panel-settings" label="Painel Admin" sub="Controle geral do AgendMy" to="/admin" cls="admin" /> : null}
              <Item icon="dashboard" label="Dashboard" sub="Números do dia, receita e faltas" to="/negocio/dashboard" />
              <Item icon="content-cut" label="Gerenciar Serviços" to="/negocio/servicos" />
              <Item icon="group" label="Gerenciar Profissionais" to="/negocio/profissionais" />
              <Item icon="local-offer" label="Gerenciar Promoções" sub="Desconto em % em cada serviço" to="/negocio/servicos?promo=1" />
              {isPetShop(business) ? <Item icon="home" label="Onde você atende" sub={{ home: 'Na casa do cliente', both: 'No seu endereço e na casa do cliente', shop: 'No seu endereço ou na casa do cliente' }[homeOffer(business)?.mode || 'shop']} to="/negocio/onde-atende" /> : null}
              {isPetShop(business) && !isHomeOnly(business) ? <Item icon="directions-car" label="Leva e traz" sub={business.petTransport?.enabled ? 'Ligado: clientes escolhem ao agendar' : 'Busque e entregue o pet do cliente'} to="/negocio/leva-e-traz" /> : null}
              {managing ? null : <Item icon="chat" label="Mensagens" sub={unread ? `${unread} não lida${unread > 1 ? 's' : ''}` : 'Conversas com clientes'} to="/mensagens" badge={unread} />}
              <Item icon="assessment" label="Relatórios Financeiros" sub="Receita, comissões e serviços" to="/negocio/relatorios" />
              <Item icon="star-rate" label="Gerenciar Avaliações" sub="Aprovar e responder" to="/negocio/avaliacoes" />
              <Item icon="settings" label="Configurações do Negócio" to="/negocio/config" />
              <Item icon="card-membership" label="Minha Assinatura" sub={subscriptionView(business as unknown as Record<string, unknown>).label} to="/negocio/assinatura" />
              {managing ? null : <>
              <Item icon="support-agent" label="Suporte AgendMy" sub="Fale direto com a nossa equipe" to="/suporte" />
              <Item icon="notifications" label="Notificações" sub="Avisos de novos agendamentos neste celular" onClick={() => setSheet('push')} />
              <Item icon="install-mobile" label="Instalar o AgendMy" sub="Ícone na tela do celular" onClick={() => setSheet('install')} />
              <Item icon="exit-to-app" label="Sair" onClick={leave} out />
              </>}
            </div>
            {sheet === 'push' ? <Sheet onClose={() => setSheet(null)} label="Notificações"><h2>Notificações</h2><div style={{ margin: '0 -16px' }}><PushCard /></div></Sheet> : null}
            {sheet === 'install' ? <Sheet onClose={() => setSheet(null)} label="Instalar"><h2>Instalar o AgendMy</h2><InstallSteps /></Sheet> : null}
          </>
        );
      }}
    </StaffGate>
  );
};

export const BusinessConfig = () => (
  <StaffGate role="owner">
    {({ business }) => (
      <>
        <header className="bar-header">
          <Link to="/negocio" className="bar-back" aria-label="Voltar"><MI n="arrow-back" /></Link>
          <h1>Configurações do Negócio</h1><p>{business.name}</p>
        </header>
        <div className="hub">
          <Item icon="store" label="Dados e endereço" sub="Nome, categoria, contato, endereço e mapa" to="/negocio/config/dados" />
          <Item icon="schedule" label="Horário de funcionamento" sub="Dias e horas em que o estabelecimento abre" to="/negocio/config/horarios" />
          <Item icon="photo-library" label="Logo, capa e fotos" sub="O que os clientes veem na sua página" to="/negocio/config/fotos" />
          <Item icon="notifications-active" label="Lembretes e políticas" sub="Lembrete, cancelamento, comissão e pagamento" to="/negocio/config/preferencias" />
        </div>
      </>
    )}
  </StaffGate>
);
