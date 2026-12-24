// Sair da conta: abre direto a tela "Escolha o tipo de conta".
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';

export const useLeave = () => {
  const { logout } = useAuth();
  const nav = useNavigate();
  return async () => {
    await logout();
    nav('/entrar', { replace: true });
  };
};
