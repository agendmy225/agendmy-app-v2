import { isHomeOnly } from '../lib/homeService';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Business } from '../lib/types';
import { money, ratingText } from '../lib/format';
import { usePromoInfo } from '../lib/promos';
import { agendmyRatingOf } from '../lib/agendmyRating';
import { Seal } from './Seal';
import { distanceKm } from '../lib/cityLocation';
import { requestedArea } from '../lib/categoryRequest';
import { useHome } from '../lib/home';
import { specialties } from '../lib/subcategories';
import { useImage } from '../lib/images';
import { Img, MI } from './ui';

export const distanceText = (b: Business, me?: { lat?: number; lon?: number }) => {
  if (!me || typeof me.lat !== 'number' || typeof me.lon !== 'number' || !b.location || isHomeOnly(b)) return null;
  const km = distanceKm(me.lat, me.lon, b.location.latitude, b.location.longitude);
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(km < 10 ? 1 : 0).replace('.', ',')} km`;
};

/**
 * Card de estabelecimento (estilo das vitrines de app de entrega): imagem quadrada com a logo,
 * selo verde de desconto e preco "a partir de" quando ha promocao, nome, categoria e nota.
 */
const apptsText = (n: number) => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'agendamento' : 'agendamentos'}`;

export const InfoCard = ({ b, catName }: { b: Business; catName?: string }) => {
  const promo = usePromoInfo(b);
  const ours = agendmyRatingOf(b);
  const cover = b.coverImage || b.imageUrl || b.logo;
  const coverUrl = useImage(cover);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [coverUrl]);
  const { categories, sub } = useHome();
  const noPhoto = !cover || failed;
  const showLogo = !!b.logo && b.logo !== cover;
  return (
    <Link to={`/e/${b.id}`} className="info-card">
      <div className="img">
        {coverUrl && !failed ? <img src={coverUrl} alt="" loading="lazy" onError={() => setFailed(true)} /> : null}
        {noPhoto ? (
          <span className="ic-empty">
            <MI n={categories.find((c) => c.id === b.category)?.icon || 'storefront'} size={44} />
            <b>{b.name}</b>
          </span>
        ) : null}
        {showLogo ? <span className="ic-logo"><Img src={b.logo} /></span> : null}
        {b.hasActivePromotions ? <span className="promo-badge">{promo && promo.pct > 0 ? `-${promo.pct}%` : 'Promoção'}</span> : null}
      </div>
      <div className="txt">
        {promo && promo.price > 0 ? (
          <div className="promo-price">
            <small>a partir de</small>
            <span><b>{money(promo.price)}</b>{promo.old > promo.price ? <s>{money(promo.old)}</s> : null}</span>
          </div>
        ) : null}
        <h3>{b.name || 'Nome não disponível'}</h3>
        <p>{requestedArea(b) || specialties(b, categories, sub).join(', ') || catName || b.category || 'Serviços'}</p>
        {Number(b.appointmentsCount) > 0 ? <div className="ic-appts"><MI n="event_available" size={13} />{apptsText(Number(b.appointmentsCount))}</div> : null}
        {Number(b.rating) > 0 || b.recommended ? (
          <div className="ic-foot">
            {Number(b.rating) > 0 ? <div className="rt">{ratingText(b.rating)}</div> : <span />}
            {b.recommended ? <Seal /> : null}
          </div>
        ) : null}
        {ours ? <div className="ic-ours"><MI n="workspace-premium" size={14} />Nota AgendMy <b>{ratingText(ours.score)}</b></div> : null}
      </div>
    </Link>
  );
};
