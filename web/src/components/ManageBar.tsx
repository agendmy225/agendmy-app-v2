// Faixa fixa enquanto o admin esta dentro do negocio de um dono.
import { useNavigate } from 'react-router-dom';
import { stopManaging, useManaged } from '../lib/adminView';
import { MI } from './ui';

export const ManageBar = () => {
  const managed = useManaged();
  const nav = useNavigate();
  if (!managed) return null;
  return (
    <div className="manage-bar" role="status">
      <MI n="admin-panel-settings" size={20} />
      <span className="ell">Você está editando <b>{managed.name || 'este negócio'}</b></span>
      <button onClick={() => { stopManaging(); nav(`/admin/estabelecimentos/${managed.id}`); }}>Sair</button>
    </div>
  );
};
