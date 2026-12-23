// Aviso para o dono: atendimentos que ja passaram e ninguem deu baixa (nao entram na receita).
import { Link } from 'react-router-dom';
import { isOverdue, overdueText, useStaffAppointments, type StaffAppt } from '../lib/staff';

export const OverdueNoticeView = ({ list }: { list: StaffAppt[] | null }) => {
  const overdue = (list || []).filter((a) => isOverdue(a));
  if (!overdue.length) return null;
  const value = overdue.reduce((s, a) => s + (Number(a.price) || 0), 0);
  return (
    <div className="notice overdue">
      <b>Atendimentos sem finalizar.</b> {overdueText(overdue.length, value)}{' '}
      <Link className="link-btn" to="/painel?filtro=finalizar">Finalizar agora</Link>
    </div>
  );
};

export const OverdueNotice = ({ businessId }: { businessId: string }) => {
  const { list } = useStaffAppointments('owner', businessId);
  return <OverdueNoticeView list={list} />;
};
