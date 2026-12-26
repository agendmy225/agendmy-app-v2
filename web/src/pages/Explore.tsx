// "Ver todos": igual ao AllBusinessesScreen do app.
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { isFeatured } from '../lib/featured';
import { useFiltered, useHome } from '../lib/home';
import { sortRecent, sortTopRated } from '../lib/cityLocation';
import { InfoCard } from '../components/BusinessRow';
import { Seal } from '../components/Seal';
import { BackButton, Spinner } from '../components/ui';

const TITLES: Record<string, string> = { recent: 'Os mais recentes', top: 'Mais avaliados da região', promo: 'Estabelecimentos com promoções', selo: 'AgendMy recomenda' };

export const Explore = () => {
  const [params] = useSearchParams();
  const kind = params.get('lista') || 'recent';
  const { loading, categories } = useHome();
  const list = useFiltered();
  const catName = useMemo(() => {
    const m = new Map(categories.map((c) => [c.id, c.name]));
    return (id?: string) => (id ? m.get(id) : undefined);
  }, [categories]);
  const shown = useMemo(() => (kind === 'top' ? sortTopRated(list) : kind === 'promo' ? list.filter((b) => b.hasActivePromotions) : kind === 'selo' ? sortTopRated(list.filter(isFeatured)) : sortRecent(list)), [kind, list]);
  return (
    <>
      <div className="screen-header">
        <BackButton className="" />
        <h1>{TITLES[kind] || TITLES.recent}</h1>
      </div>
      <div className="home-body vlist">
        {kind === 'selo' ? <p className="seal-intro"><Seal /> Estabelecimentos com nota alta, muitos clientes atendidos e bem avaliados.</p> : null}
        {loading ? <Spinner text="Carregando..." /> : !shown.length ? <p className="empty-text">Nenhum estabelecimento encontrado.</p>
          : shown.map((b) => <InfoCard key={b.id} b={b} catName={catName(b.category)} />)}
      </div>
    </>
  );
};
