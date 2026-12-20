import { Link } from 'react-router-dom';
import type { Business } from '../lib/types';
import { ratingText } from '../lib/format';
import { distanceKm } from '../lib/cityLocation';
import { Img } from './ui';

export const distanceText = (b: Business, me?: { lat?: number; lon?: number }) => {
  if (!me || typeof me.lat !== 'number' || typeof me.lon !== 'number' || !b.location) return null;
  const km = distanceKm(me.lat, me.lon, b.location.latitude, b.location.longitude);
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(km < 10 ? 1 : 0).replace('.', ',')} km`;
};

/** Card igual ao do app (imagem, nome, categoria, nota). */
export const InfoCard = ({ b, catName }: { b: Business; catName?: string }) => {
  return (
    <Link to={`/e/${b.id}`} className="info-card">
      <div className="img"><Img src={b.coverImage || b.logo || b.imageUrl} /></div>
      <div>
        <h3>{b.name || 'Nome não disponível'}</h3>
        <p>{catName || b.category || 'Serviços'}</p>
        {Number(b.rating) > 0 ? <div className="rt">{ratingText(b.rating)}</div> : null}
      </div>
    </Link>
  );
};
