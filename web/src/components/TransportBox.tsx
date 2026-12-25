import type { TransportInfo } from '../lib/types';
import { addressUrl, TRANSPORT_LABEL } from '../lib/petTransport';
import { MI } from './ui';

/** Aviso de leva e traz no card do agendamento. "route": botao para quem vai buscar o pet. */
export const TransportBox = ({ info, route }: { info?: TransportInfo; route?: boolean }) => {
  if (!info) return null;
  return (
    <div className="lt-box">
      <b><MI n="directions-car" />Leva e traz: {(TRANSPORT_LABEL[info.type] || '').toLowerCase()}</b>
      <p>{info.address}{info.reference ? <small>{info.reference}</small> : null}</p>
      {route ? <a className="abtn" href={addressUrl(info.address)} target="_blank" rel="noreferrer"><MI n="directions" />Rota</a> : null}
    </div>
  );
};
