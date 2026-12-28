// Regras de cancelamento e falta que o dono define em Lembretes e politicas.
import { normalizeRate, pctText } from './commission';
import { money } from './format';
import type { Business } from './types';

/** hours: antecedencia minima; fee e noShow: fracao do preco (0,2 = 20%). */
export const policyOf = (b?: Pick<Business, 'policies'> | null) => ({
  hours: Math.max(0, Number(b?.policies?.cancellationTimeLimit ?? 24) || 0),
  fee: normalizeRate(b?.policies?.cancellationFee),
  noShow: normalizeRate(b?.policies?.noShowFee),
});

const hoursText = (h: number) => `${h} ${h === 1 ? 'hora' : 'horas'}`;

/** Frase mostrada ao cliente antes de confirmar. */
export const policyText = (b: Pick<Business, 'policies'>) => {
  const p = policyOf(b);
  const cancel = p.fee
    ? p.hours
      ? `Você pode cancelar sem custo até ${hoursText(p.hours)} antes. Depois disso, o estabelecimento pode cobrar ${pctText(p.fee)}% do valor.`
      : `O estabelecimento pode cobrar ${pctText(p.fee)}% do valor se você cancelar.`
    : p.hours ? `Se precisar cancelar, avise até ${hoursText(p.hours)} antes.` : 'Você pode cancelar até a hora marcada, sem taxa.';
  return cancel + (p.noShow ? ` Falta sem avisar: ${pctText(p.noShow)}% do valor.` : '');
};

/** Aviso ao cliente que vai cancelar em cima da hora; null: esta dentro do prazo. */
export const lateCancelText = (b: Pick<Business, 'policies'> | null | undefined, hoursLeft: number, price: number) => {
  const p = policyOf(b);
  if (!b || (p.hours && hoursLeft >= p.hours) || (!p.hours && !p.fee)) return null;
  const fee = p.fee ? `O estabelecimento pode cobrar ${money(price * p.fee)} (${pctText(p.fee)}% do valor).` : `O estabelecimento pede aviso com ${hoursText(p.hours)} de antecedência.`;
  return p.hours ? `Faltam menos de ${hoursText(p.hours)}. ${fee}` : fee;
};
