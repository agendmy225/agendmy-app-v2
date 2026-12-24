// Mural do profissional (dados, fotos e video), usado na pagina do estabelecimento
// e na area do profissional ("Ver meu portfolio"), sem depender da pagina do estabelecimento.
import { useState, type ReactNode } from 'react';
import type { Professional } from '../lib/types';
import { instagramUrl, ratingText } from '../lib/format';
import { useImage } from '../lib/images';
import { Avatar, MI } from './ui';

export const GalleryImage = ({ path, onOpen }: { path: string; onOpen: (url: string) => void }) => {
  const url = useImage(path);
  return <button onClick={() => url && onOpen(url)} aria-label="Ampliar foto">{url ? <img src={url} alt="" loading="lazy" /> : null}</button>;
};

export const Video = ({ src }: { src: string }) => {
  const url = useImage(src);
  return url ? <video className="video" src={url} controls playsInline preload="metadata" /> : null;
};

export const PhotoViewer = ({ url, onClose }: { url: string | null; onClose: () => void }) =>
  url ? (
    <div className="viewer" onClick={onClose}>
      <img src={url} alt="" />
      <button className="circle-btn" aria-label="Fechar"><MI n="close" /></button>
    </div>
  ) : null;

/** booking: aberto pelo link do profissional. Os servicos (children) vem antes e as fotos viram uma faixa. */
export const ProPortfolio = ({ pro, children, booking }: { pro: Professional; children?: ReactNode; booking?: boolean }) => {
  const [viewer, setViewer] = useState<string | null>(null);
  const insta = instagramUrl(pro.instagram);
  const photos = (pro.portfolioImages || []).filter(Boolean);
  const instaRow = insta ? <a className="row-ic" style={{ marginTop: 10 }} href={insta} target="_blank" rel="noreferrer"><MI n="camera-alt" /><span style={{ color: '#d31027' }}>{pro.instagram}</span></a> : null;
  if (booking) {
    return (
      <>
        <div className="pro-line">
          <Avatar src={pro.image} name={pro.name} className="round" />
          <div>
            <h2>{pro.name}</h2>
            <div className="meta">
              {pro.specialty ? <span>{pro.specialty}</span> : null}
              {Number(pro.rating) > 0 ? <span className="star">{ratingText(pro.rating)}{pro.reviewsCount ? ` (${pro.reviewsCount})` : ''}</span> : null}
            </div>
          </div>
        </div>
        {children}
        {photos.length ? <><h3>Fotos dos trabalhos</h3><div className="strip">{photos.map((g) => <GalleryImage key={g} path={g} onOpen={setViewer} />)}</div></> : null}
        {pro.portfolioVideo ? <Video src={pro.portfolioVideo} /> : null}
        {pro.bio || insta ? <h3>Sobre {pro.name.split(' ')[0]}</h3> : null}
        {pro.bio ? <p style={{ fontSize: 14 }}>{pro.bio}</p> : null}
        {instaRow}
        <PhotoViewer url={viewer} onClose={() => setViewer(null)} />
      </>
    );
  }
  return (
    <>
      <div className="pro-top" style={{ textAlign: 'center' }}>
        <Avatar src={pro.image} name={pro.name} className="lg round" />
        <h2 style={{ margin: '10px 0 2px' }}>{pro.name}</h2>
        <div className="meta" style={{ justifyContent: 'center' }}>
          {pro.specialty ? <span>{pro.specialty}</span> : null}
          {Number(pro.rating) > 0 ? <span className="star">{ratingText(pro.rating)}{pro.reviewsCount ? ` (${pro.reviewsCount})` : ''}</span> : null}
        </div>
      </div>
      {pro.bio ? <p style={{ marginTop: 12, fontSize: 14 }}>{pro.bio}</p> : null}
      {instaRow}
      {photos.length ? (
        <><h3>Portfólio</h3><div className="gallery">{photos.map((g) => <GalleryImage key={g} path={g} onOpen={setViewer} />)}</div></>
      ) : null}
      {pro.portfolioVideo ? <Video src={pro.portfolioVideo} /> : null}
      {!photos.length && !pro.portfolioVideo ? <p className="muted" style={{ marginTop: 16, textAlign: 'center' }}>Nenhuma foto no portfólio ainda.</p> : null}
      {children}
      <PhotoViewer url={viewer} onClose={() => setViewer(null)} />
    </>
  );
};
