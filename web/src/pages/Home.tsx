// Inicio: igual ao HomeScreen do app.
import { Bell } from '../lib/announcements';
import { SubscriptionBanner } from '../lib/subscription';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { lastUserType, useAuth } from '../auth';
import { activeFilterCount, useFiltered, useHome } from '../lib/home';
import { sortRecent, sortTopRated } from '../lib/cityLocation';
import { requestedArea } from '../lib/categoryRequest';
import { isFeatured } from '../lib/featured';
import { scrollToTop } from '../lib/scroll';
import { activeSubs, specialties } from '../lib/subcategories';
import type { Business } from '../lib/types';
import { ratingText } from '../lib/format';
import { BusinessMap } from '../components/LazyMap';
import { InfoCard } from '../components/BusinessRow';
import { CategorySheet, CitySheet, FilterSheet } from '../components/HomeSheets';
import { InstallBanner } from '../components/InstallBanner';
import { BannerCarousel, type Slide } from '../components/BannerCarousel';
import { watchActiveBanners, type Banner } from '../lib/banners';
import { Avatar, MI, Spinner } from '../components/ui';
import { Navigate, useNavigate } from 'react-router-dom';

/** Secao com um card so: ele ocupa a largura toda. */
const hlist = (l: Business[]) => (l.length === 1 ? 'hlist one' : 'hlist');

export const Home = () => {
  const { profile, ready } = useAuth();
  const home = useHome();
  const { loading, error, categories, place, geo, filters, search, setSearch, category, setCategory, sub, setSub } = home;
  const list = useFiltered();
  const nav = useNavigate();
  const [sheet, setSheet] = useState<'filter' | 'city' | 'cats' | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useMemo(() => home.businesses.find((b) => b.id === selectedId) || null, [home.businesses, selectedId]);

  const catName = useMemo(() => {
    const m = new Map(categories.map((c) => [c.id, c.name]));
    return (id?: string) => (id ? m.get(id) : undefined);
  }, [categories]);
  const me = useMemo(
    () => (typeof place.lat === 'number' && typeof place.lon === 'number' && !place.manual ? { lat: place.lat, lon: place.lon } : null),
    [place],
  );
  const recent = useMemo(() => sortRecent(list).slice(0, 20), [list]);
  const top = useMemo(() => sortTopRated(list).slice(0, 10), [list]);
  const promos = useMemo(() => list.filter((b) => b.hasActivePromotions), [list]);
  // Destaques: quem tem o selo, mais quem o Admin colocou e menos quem ele tirou.
  // Primeiro os colocados pelo Admin, depois os de maior nota.
  const recommended = useMemo(() => list.filter(isFeatured).sort((a, b) =>
    Number(b.featuredMode === 'on') - Number(a.featuredMode === 'on') || (Number(b.rating) || 0) - (Number(a.rating) || 0)), [list]);
  // Com poucos cadastros o top 10 repetia os mesmos cards: com menos de 3 itens, todos ja
  // mostrados acima, ele nao aparece. A secao de promocoes aparece sempre (pedido do dono do app).
  const showTop = useMemo(() => {
    const seen = new Set([...recommended, ...recent].map((b) => b.id));
    return top.length >= 3 || top.some((b) => !seen.has(b.id));
  }, [recommended, recent, top]);
  const searching = !!search.trim() || !!category;
  // dentro da categoria: so as subcategorias que alguem da lista ja marcou
  const subs = useMemo(() => activeSubs(categories.find((c) => c.id === category))
    .filter((s) => s.id === sub || list.some((b) => b.subcategories?.includes(s.id))), [categories, category, sub, list]);
  const results = useMemo(() => (sub ? list.filter((b) => b.subcategories?.includes(sub)) : list), [list, sub]);
  const [ads, setAds] = useState<Banner[]>([]);
  useEffect(() => watchActiveBanners(setAds), []);
  // propagandas cadastradas no Admin (sem nenhuma no ar, o carrossel nao aparece)
  const slides = useMemo<Slide[]>(() => ads.map((a) => ({ key: a.id, image: a.imageUrl, title: a.title, link: a.link })), [ads]);

  const locText = geo === 'asking' && !place.city ? 'Obtendo sua localização...'
    : !place.manual && place.addr ? place.addr : place.city ? [place.city, place.state].filter(Boolean).join(', ') : 'Localização não disponível';

  // conta de profissional nao tem a tela inicial de cliente: abre na agenda dele
  if (profile?.userType === 'professional') return <Navigate to="/painel" replace />;
  if (!ready && lastUserType() === 'professional') return <Spinner />;

  return (
    <div className="home-page">
      <header className="home-header">
        <div className="loc">
          <MI n="location-on" />
          <div className="loc-info">
            <div className="loc-label">SUA LOCALIZAÇÃO</div>
            <div className="loc-addr">{locText}</div>
          </div>
          <button className="loc-change" onClick={() => setSheet('city')}>{geo === 'denied' && !place.city ? 'PERMITIR' : 'ALTERAR'}</button>
        </div>
        {profile ? <span style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}><Bell /><span className="logo">Agend<b>My</b></span></span> : <Link to="/entrar" className="btn small">Entrar</Link>}
      </header>

      <div className="home-body">
        <div className="search-bar">
          <MI n="search" />
          <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); }}
            placeholder="Buscar estabelecimentos ou serviços" aria-label="Buscar" />
          <button className={`filter-icon${activeFilterCount(filters) ? ' filter-dot' : ''}`} aria-label="Filtros" onClick={() => setSheet('filter')}><MI n="filter-list" /></button>
        </div>
        {profile?.userType === 'owner' ? <SubscriptionBanner /> : null}
        <InstallBanner />
        {!searching ? <BannerCarousel slides={slides} onCategory={(c) => { setCategory(c); scrollToTop(); }} /> : null}

        {error ? (
          <div className="empty"><MI n="error-outline" size={48} color="var(--error)" /><p style={{ color: 'var(--error)', margin: '12px 0' }}>{error}</p><button className="btn" onClick={home.reload}>Tentar Novamente</button></div>
        ) : loading ? <Spinner text="Carregando..." /> : searching ? (
          <>
            <div className="back-row">
              <button aria-label="Voltar" onClick={() => { setSearch(''); setCategory(null); }}><MI n="arrow-back" /></button>
              <div className="grow">
                <div className="section-title">{search.trim() ? `Resultados para "${search}"` : `Negócios em "${catName(category || '') || category}"`}</div>
                {results.length ? <div className="results-count">{results.length} {results.length === 1 ? 'encontrado' : 'encontrados'}</div> : null}
              </div>
            </div>
            {subs.length ? (
              <div className="sub-chips" role="group" aria-label="Subcategorias">
                <button className="chip" aria-pressed={!sub} onClick={() => setSub(null)}>Todos</button>
                {subs.map((s) => <button key={s.id} className="chip" aria-pressed={sub === s.id} onClick={() => setSub(s.id)}>{s.name}</button>)}
              </div>
            ) : null}
            {!results.length ? <p className="empty-text">Nenhum resultado encontrado para "{search || subs.find((s) => s.id === sub)?.name || catName(category || '') || 'filtro selecionado'}".</p> : (
              <div className="vlist">{results.map((b) => <InfoCard key={b.id} b={b} catName={catName(b.category)} />)}</div>
            )}
          </>
        ) : (
          <>
            <div className="cats" role="group" aria-label="Categorias">
              <button className="cat active" aria-haspopup="dialog" onClick={() => setSheet('cats')}>
                <span className="ic"><MI n="apps" /></span><span className="nm">Todos</span>
              </button>
              {categories.map((c) => (
                <button key={c.id} className={`cat${category === c.id ? ' active' : ''}`} onClick={() => setCategory(c.id)}>
                  <span className="ic"><MI n={c.icon || 'category'} /></span><span className="nm">{c.name}</span>
                </button>
              ))}
            </div>

            {recommended.length ? (
              <div>
                <div className="section-header" style={{ marginTop: 0 }}>
                  <div className="section-title">Agend<span style={{ color: 'var(--brand-red)' }}>My</span> recomenda</div>
                  <Link to="/explorar?lista=selo" className="see-all">Ver mais</Link>
                </div>
                <div className={hlist(recommended)}>
                  {recommended.map((b) => <InfoCard key={b.id} b={b} catName={catName(b.category)} />)}
                </div>
              </div>
            ) : null}

            <div className="map-box">
              <BusinessMap businesses={home.businesses} focus={list} me={me} onSelect={(b) => setSelectedId(b.id)} onLocate={home.locate} locating={geo === 'asking'} emptyText="Nenhum estabelecimento com endereço no mapa ainda.">
                {selected ? (
                  <div className="map-card">
                    <Avatar src={selected.logo || selected.imageUrl} name={selected.name} className="sm round" />
                    <div className="grow">
                      <strong style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selected.name}</strong>
                      <div className="meta">{Number(selected.rating) > 0 ? <span className="star">{ratingText(selected.rating)}</span> : null}<span>{requestedArea(selected) || specialties(selected, categories).join(', ') || catName(selected.category)}</span></div>
                    </div>
                    <button className="btn small" onClick={() => nav(`/e/${selected.id}`)}>Ver</button>
                    <button className="x" aria-label="Fechar" onClick={() => setSelectedId(null)}><MI n="close" size={20} /></button>
                  </div>
                ) : null}
              </BusinessMap>
            </div>

            <div className="section-header">
              <div className="section-title">Os 20 mais recentes</div>
              <Link to="/explorar?lista=recent" className="see-all">Ver todos</Link>
            </div>
            <div className={hlist(recent)}>
              {recent.length ? recent.map((b) => <InfoCard key={b.id} b={b} catName={catName(b.category)} />) : <p className="empty-text">Nenhum estabelecimento encontrado.</p>}
            </div>

            {showTop ? (
              <>
                <div className="section-header">
                  <div className="section-title">Os top 10 mais avaliados da região</div>
                  <Link to="/explorar?lista=top" className="see-all">Ver todos</Link>
                </div>
                <div className={hlist(top)}>
                  {top.map((b) => <InfoCard key={b.id} b={b} catName={catName(b.category)} />)}
                </div>
              </>
            ) : null}

            <div className="section-header">
              <div className="section-title">Estabelecimentos com promoções</div>
              <Link to="/explorar?lista=promo" className="see-all">Ver todas</Link>
            </div>
            <div className={hlist(promos)}>
              {promos.length ? promos.map((b) => <InfoCard key={b.id} b={b} catName={catName(b.category)} />) : <p className="empty-text">Nenhuma promoção encontrada.</p>}
            </div>
          </>
        )}
      </div>

      {sheet === 'filter' ? <FilterSheet onClose={() => setSheet(null)} /> : null}
      {sheet === 'city' ? <CitySheet onClose={() => setSheet(null)} /> : null}
      {sheet === 'cats' ? <CategorySheet onClose={() => setSheet(null)} onPick={(c) => { setCategory(c); scrollToTop(); }} /> : null}
    </div>
  );
};
