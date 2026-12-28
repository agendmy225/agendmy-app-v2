// Profissional: Meus Horarios e Perfil (iguais as abas do app).
import { useState } from 'react';
import { useAuth } from '../auth';
import { useSupportUnread } from '../lib/chat';
import { useLeave } from '../lib/leave';
import { StaffGate } from '../components/StaffGate';
import { AboutEditor, changeProPhoto, PortfolioEditor, ScheduleEditor } from '../components/ProEditors';
import { Img, MI, Sheet, Spinner, toast } from '../components/ui';
import { ProPortfolio } from '../components/ProPortfolio';
import { useImage } from '../lib/images';
import { friendlyError, reviewsText } from '../lib/format';
import { CommonMenu, Footer, MenuItem } from './Account';
import { share } from './BusinessPage';
import type { Professional } from '../lib/types';

export const MyHours = () => (
  <StaffGate role="professional">
    {({ business, professional }) => (
      <div className="pro-area">
        <header className="bar-header"><h1>Meus Horários</h1><p>Os clientes só conseguem agendar nesses horários</p></header>
        <div className="form-page">{!professional ? <Spinner /> : <ScheduleEditor key={professional.id} pro={professional} business={business} />}</div>
      </div>
    )}
  </StaffGate>
);

const ProHeader = ({ pro, uid, email, businessName }: { pro: Professional | null; uid: string; email: string; businessName: string }) => {
  const photo = useImage(pro?.image || null);
  const [busy, setBusy] = useState(false);
  const name = pro?.name || 'Profissional';
  const rating = Number(pro?.rating) || 0;
  const count = Number(pro?.reviewsCount) || 0;
  const change = async () => {
    if (!pro || busy) return;
    setBusy(true);
    try {
      if (await changeProPhoto(pro, uid)) toast('Foto atualizada');
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pro-head">
      <button className="pro-av" onClick={change} disabled={!pro || busy} aria-label="Trocar foto">
        {photo ? <img src={photo} alt="" /> : <span>{name.charAt(0).toUpperCase()}</span>}
        <i className="cam">{busy ? '…' : <MI n="photo-camera" size={16} />}</i>
      </button>
      {pro ? <button className="link-btn" onClick={change} disabled={busy}>{busy ? 'Enviando foto...' : 'Trocar foto'}</button> : null}
      <div className="nm">{name}</div>
      {pro?.specialty ? <div className="sp">{pro.specialty}</div> : null}
      <div className="em">{email}</div>
      {rating > 0 ? <div className="rt"><MI n="star" size={16} color="#FFC107" /><b>{rating.toFixed(1).replace('.', ',')}</b><span>({reviewsText(count)})</span></div> : null}
      {businessName ? <div className="bz"><MI n="store" size={16} color="var(--primary)" />{businessName}</div> : null}
    </div>
  );
};

/** Link do profissional, pronto para colar na bio do Instagram. */
const MyLink = ({ pro, businessName }: { pro: Professional; businessName: string }) => {
  const url = `${window.location.origin}/p/${pro.id}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copiado');
    } catch {
      toast('Não deu para copiar. Segure o dedo no link e toque em Copiar.');
    }
  };
  return (
    <>
      <h2>Meu link de agendamento</h2>
      <p style={{ fontSize: 14, textAlign: 'center' }}>Quem abre o link vê os seus serviços e já agenda com você.</p>
      <div className="link-box">{url.replace(/^https?:\/\//, '')}</div>
      <div className="actions" style={{ marginTop: 10 }}>
        <button className="btn" onClick={copy}>Copiar link</button>
        <button className="btn ghost" onClick={() => share(`${pro.name} | ${businessName}`, url)}>Compartilhar</button>
      </div>
      <h3>Como colocar na bio do Instagram</h3>
      <ol className="steps-list">
        <li>Toque em <strong>Copiar link</strong> aqui em cima.</li>
        <li>No Instagram, abra o seu perfil e toque em <strong>Editar perfil</strong> (no iPhone, <strong>Editar</strong>).</li>
        <li>Toque em <strong>Links</strong> e em <strong>Adicionar link externo</strong>.</li>
        <li>Cole o link no campo <strong>URL</strong>, escreva “Agende comigo” no título e salve.</li>
      </ol>
    </>
  );
};

/** Portfolio direto no perfil: o profissional ve o que ja esta na pagina e edita num toque. */
const PortfolioCard = ({ pro, onEdit, onView }: { pro: Professional; onEdit: () => void; onView: () => void }) => {
  const photos = (pro.portfolioImages || []).filter(Boolean);
  return (
    <section className="pf-card">
      <h2>Minhas fotos</h2>
      <p>{photos.length || pro.portfolioVideo
        ? 'Os clientes veem na sua galeria, na página do estabelecimento.'
        : 'Mostre seus trabalhos: os clientes veem na sua galeria, na página do estabelecimento.'}</p>
      {photos.length ? (
        <div className="strip">{photos.map((u) => <button key={u} onClick={onEdit} aria-label="Editar fotos"><Img src={u} /></button>)}</div>
      ) : null}
      <div className="acts">
        <button className="btn small" onClick={onEdit}>{photos.length ? 'Editar fotos e vídeo' : 'Adicionar fotos'}</button>
        <button className="btn small ghost" onClick={onView}>Como os clientes veem</button>
      </div>
    </section>
  );
};

export const MyArea = () => {
  const { user } = useAuth();
  const supportUnread = useSupportUnread(user?.uid);
  const leave = useLeave();
  const [sheet, setSheet] = useState<'portfolio' | 'view' | 'about' | 'link' | null>(null);
  return (
    <StaffGate role="professional">
      {({ business, professional }, profile) => (
        <div className="pro-area">
          <div className="screen-header"><h1>Meu Perfil</h1></div>
          <ProHeader pro={professional} uid={profile.uid} email={profile.email} businessName={business.name} />
          {professional ? <PortfolioCard pro={professional} onEdit={() => setSheet('portfolio')} onView={() => setSheet('view')} /> : null}
          <div className="menu">
            {professional ? <MenuItem icon="format-quote" label="Apresentação e Instagram" sub={professional.bio || professional.instagram ? 'O que os clientes leem sobre você' : 'Conte aos clientes quem você é'} onClick={() => setSheet('about')} /> : null}
            {professional ? <MenuItem icon="link" label="Meu link de agendamento" sub="Para a bio do Instagram e o WhatsApp" onClick={() => setSheet('link')} /> : null}
            <MenuItem icon="storefront" label="Página do estabelecimento" sub={business.name} to={`/e/${business.id}`} />
            <MenuItem icon="campaign" label="Comunicados" to="/comunicados" />
            <MenuItem icon="edit" label="Editar Perfil" sub="Nome, telefone, e-mail e senha" to="/editar-perfil" />
            <MenuItem icon="help-outline" label="Suporte" sub="Fale direto com a nossa equipe" to="/suporte" badge={supportUnread} />
            <CommonMenu />
          </div>
          <button className="logout-btn" onClick={leave}>Sair da Conta</button>
          <Footer />
          {sheet === 'portfolio' && professional ? (
            <Sheet onClose={() => setSheet(null)} label="Meu portfólio">
              <h2>Meu portfólio</h2>
              <PortfolioEditor pro={professional} uploaderUid={profile.uid} hidePhoto />
            </Sheet>
          ) : null}
          {sheet === 'about' && professional ? (
            <Sheet onClose={() => setSheet(null)} label="Apresentação e Instagram">
              <h2>Apresentação e Instagram</h2>
              <AboutEditor pro={professional} onDone={() => setSheet(null)} />
            </Sheet>
          ) : null}
          {sheet === 'link' && professional ? (
            <Sheet onClose={() => setSheet(null)} label="Meu link de agendamento">
              <MyLink pro={professional} businessName={business.name} />
            </Sheet>
          ) : null}
          {sheet === 'view' && professional ? (
            <Sheet onClose={() => setSheet(null)} label="Meu portfólio">
              <ProPortfolio pro={professional} />
            </Sheet>
          ) : null}
        </div>
      )}
    </StaffGate>
  );
};
