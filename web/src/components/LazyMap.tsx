// Mapa carregado so quando aparece na tela (Leaflet e pesado).
import { lazy, Suspense, type ComponentProps } from 'react';

const Real = lazy(() => import('./BusinessMap').then((m) => ({ default: m.BusinessMap })));

export const BusinessMap = (props: ComponentProps<typeof Real>) => (
  <Suspense fallback={<div className="map-wrap" style={{ background: '#e8e2dd' }} />}>
    <Real {...props} />
  </Suspense>
);
