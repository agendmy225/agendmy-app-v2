// Selo "AgendMy recomenda" (estabelecimentos bem avaliados, com agenda movimentada e em dia).
import { MI } from './ui';

export const Seal = ({ full }: { full?: boolean }) => (
  <span className={`am-seal${full ? ' full' : ''}`} title="AgendMy recomenda" aria-label="AgendMy recomenda">
    <MI n="verified" size={full ? 16 : 13} />
    <span>Agend<b>My</b>{full ? ' recomenda' : ''}</span>
  </span>
);
