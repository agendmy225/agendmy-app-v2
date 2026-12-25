import type { HomeVisit, TransportInfo } from '../lib/types';
import { addressUrl, TRANSPORT_LABEL } from '../lib/petTransport';
import { MI } from './ui';

/**
 * Aviso no card do agendamento: leva e traz ou atendimento na casa do cliente.
 * "staff": quem vai ate o endereco ve o botao de rota e o tempo reservado.
 */
export const TransportBox = ({ appt, staff }: {
  appt: { transport?: TransportInfo; homeVisit?: HomeVisit; travelMin?: number }; staff?: boolean;
}) => {
  const { transport, homeVisit } = appt;
  const info = homeVisit || transport;
  if (!info) return null;
  return (
    <div className="lt-box">
      {homeVisit
        ? <b><MI n="home" />{staff ? 'Atender na casa do cliente' : 'Atendimento na sua casa'}</b>
        : <b><MI n="directions-car" />Leva e traz: {(TRANSPORT_LABEL[transport!.type] || '').toLowerCase()}</b>}
      {info.address ? <p>{info.address}{info.reference ? <small>{info.reference}</small> : null}</p> : null}
      {staff && homeVisit && appt.travelMin ? <p className="lt-time"><MI n="schedule" size={16} />{appt.travelMin} min reservados para o deslocamento</p> : null}
      {staff && info.address ? <a className="abtn" href={addressUrl(info.address)} target="_blank" rel="noreferrer"><MI n="directions" />Rota</a> : null}
    </div>
  );
};
