// Profissional: Meus Horarios e Perfil (iguais as abas do app).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLeave } from '../lib/leave';
import { StaffGate } from '../components/StaffGate';
import { changeProPhoto, PortfolioEditor, ScheduleEditor } from '../components/ProEditors';
import { MI, Sheet, Spinner, toast } from '../components/ui';
import { ProPortfolio } from '../components/ProPortfolio';
import { useImage } from '../lib/images';
import { friendlyError } from '../lib/format';
import { CommonMenu, Footer, MenuItem } from './Account';
import type { Professional } from '../lib/types';

export const MyHours = () => (
  <StaffGate role="professional">
    {({ business, professional }) => (
      <>
        <header className="bar-header"><h1>Meus Horários</h1><p>Os clientes só conseguem agendar nesses horários</p></header>
        <div className="form-page">{!professional ? <Spinner /> : <ScheduleEditor key={professional.id} pro={professional} business={business} />}</div>
      </>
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

export const MyArea = () => {
  const leave = useLeave();
  const [sheet, setSheet] = useState<'portfolio' | 'view' | null>(null);
  return (
    <StaffGate role="professional">
      {({ business, professional }, profile) => (
        <>
          <div className="screen-header"><h1>Meu Perfil</h1></div>
          <ProHeader pro={professional} uid={profile.uid} email={profile.email} businessName={business.name} />
          <div className="menu">
            {professional ? <MenuItem icon="photo-library" label="Ver meu portfólio" sub="Como os clientes veem você" onClick={() => setSheet('view')} /> : null}
            {professional ? <MenuItem icon="collections" label="Editar meu portfólio (fotos e vídeo)" onClick={() => setSheet('portfolio')} /> : null}
            <MenuItem icon="campaign" label="Comunicados" to="/comunicados" />
            <MenuItem icon="edit" label="Editar Perfil" to="/editar-perfil" />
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
          <Link to="/" style={{ display: 'none' }}>início</Link>
        </>
      )}
    </StaffGate>
  );
};
