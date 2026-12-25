// Profissional: Meus Horarios e Perfil (iguais as abas do app).
import { useState } from 'react';
import { useLeave } from '../lib/leave';
import { StaffGate } from '../components/StaffGate';
import { changeProPhoto, PortfolioEditor, ScheduleEditor } from '../components/ProEditors';
import { Img, MI, Sheet, Spinner, toast } from '../components/ui';
import { ProPortfolio } from '../components/ProPortfolio';
import { useImage } from '../lib/images';
import { friendlyError } from '../lib/format';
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
      {rating > 0 ? <div className="rt"><MI n="star" size={16} color="#FFC107" /><b>{rating.toFixed(1).replace('.', ',')}</b><span>({count} avaliações)</span></div> : null}
      {businessName ? <div className="bz"><MI n="store" size={16} color="var(--primary)" />{businessName}</div> : null}
    </div>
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

/** Link pronto para a bio do Instagram: o cliente toca e cai nos servicos deste profissional. */
export const BioLinkCard = ({ url }: { url: string }) => {
  const copy = () => navigator.clipboard.writeText(url).then(
    () => toast('Link copiado. Agora cole na bio do Instagram.'),
    () => toast('Não foi possível copiar. Segure o dedo no link para copiar.'),
  );
  return (
    <section className="pf-card bio-card">
      <h2>Link para a bio do Instagram</h2>
      <p>O cliente toca no link, vê seus serviços e agenda com você.</p>
      <div className="url">{url.replace(/^https?:\/\//, '')}</div>
      <button className="btn block" onClick={copy}>Copiar link</button>
      <details>
        <summary>Como colocar na bio</summary>
        <ol>
          <li>Toque em <b>Copiar link</b>.</li>
          <li>No Instagram, abra seu perfil e toque em <b>Editar perfil</b>.</li>
          <li>Toque em <b>Links</b> e depois em <b>Adicionar link externo</b>.</li>
          <li>Cole o link, dê o título <b>Agende comigo</b> e salve.</li>
        </ol>
      </details>
    </section>
  );
};

export const MyArea = () => {
  const leave = useLeave();
  const [sheet, setSheet] = useState<'portfolio' | 'view' | null>(null);
  return (
    <StaffGate role="professional">
      {({ business, professional }, profile) => (
        <div className="pro-area">
          <div className="screen-header"><h1>Meu Perfil</h1></div>
          <ProHeader pro={professional} uid={profile.uid} email={profile.email} businessName={business.name} />
          {professional ? <PortfolioCard pro={professional} onEdit={() => setSheet('portfolio')} onView={() => setSheet('view')} /> : null}
          {professional ? <BioLinkCard url={`${window.location.origin}/p/${professional.id}`} /> : null}
          <div className="menu">
            {professional ? <MenuItem icon="share" label="Compartilhar meu link" sub="O cliente abre e já agenda com você" onClick={() => share(`${professional.name} | ${business.name}`, `${window.location.origin}/p/${professional.id}`)} /> : null}
            <MenuItem icon="storefront" label="Página do estabelecimento" sub={business.name} to={`/e/${business.id}`} />
            <MenuItem icon="campaign" label="Comunicados" to="/comunicados" />
            <MenuItem icon="edit" label="Editar Perfil" sub="Nome, telefone, e-mail e senha" to="/editar-perfil" />
            <MenuItem icon="help-outline" label="Suporte" to="/suporte" />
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
