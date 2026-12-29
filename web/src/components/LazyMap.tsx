// Mapa carregado so quando aparece na tela (Leaflet e pesado).
import { LoadGuard } from './LoadGuard';
import { lazy, Suspense, type ComponentProps } from 'react';

const Real = lazy(() => import('./BusinessMap').then((m) => ({ default: m.BusinessMap })));

export const BusinessMap = (props: ComponentProps<typeof Real>) => (
  <LoadGuard fallback={<div className="map-wrap" style={{ background: '#e8e2dd', display: 'grid', placeItems: 'center' }}>O mapa não carregou. Confira a internet.</div>}>
  <Suspense fallback={<div className="map-wrap" style={{ background: '#e8e2dd' }} />}>
    <Real {...props} />
  </Suspense>
  </LoadGuard>
);
