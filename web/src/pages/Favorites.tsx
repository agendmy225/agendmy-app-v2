// Favoritos: igual ao FavoritesScreen do app.
import { useEffect } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { dropSavedAddress, useFavorites } from '../lib/client';
import { useHome } from '../lib/home';
import { Img, MI, Spinner } from '../components/ui';

export const Favorites = () => {
  const { user, ready } = useAuth();
  const nav = useNavigate();
  const saved = useFavorites(user?.uid);
  const { businesses } = useHome();
  // o favorito guarda uma copia de quando foi salvo: mostra a foto, o nome e a nota de agora
  const list = saved && saved.map((f) => {
    const b = businesses.find((x) => x.id === f.businessId);
    return b ? {
      ...f, businessName: b.name || f.businessName, businessImage: b.imageUrl || b.coverImage || b.logo || f.businessImage,
      businessRating: Number(b.rating) || 0, businessAddress: b.address || '',
    } : { ...f, businessAddress: '' };
  });
  useEffect(() => {
    saved?.filter((f) => f.businessAddress !== undefined).forEach((f) => dropSavedAddress(f.id));
  }, [saved]);
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/entrar?volta=%2Ffavoritos" replace />;
  return (
    <>
      <div className="screen-header" style={{ background: '#fff' }}>
        <button aria-label="Voltar" onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav('/conta'))}><MI n="arrow-back" /></button>
        <h1>Favoritos</h1>
      </div>
      {list === null ? <Spinner /> : !list.length ? (
        <div className="empty" style={{ paddingTop: 60 }}>
          <MI n="favorite-border" size={56} color="var(--light-text)" />
          <p style={{ marginTop: 10 }}>Você ainda não adicionou nenhum favorito.</p>
          <Link to="/" className="btn" style={{ marginTop: 12 }}>Ver estabelecimentos</Link>
        </div>
      ) : (
        <div style={{ padding: 16 }}>
          {list.map((f) => (
            <Link key={f.id} to={`/e/${f.businessId}`} className="fav-item">
              <Img src={f.businessImage} />
              <span className="tx">
                <b>{f.businessName}</b>
                {f.businessAddress ? <small>{f.businessAddress}</small> : null}
                <span className="rt"><MI n="star" size={14} color="#FFC107" />{(Number(f.businessRating) || 0).toFixed(1)}</span>
              </span>
              <MI n="chevron-right" color="var(--light-text)" />
            </Link>
          ))}
        </div>
      )}
    </>
  );
};
