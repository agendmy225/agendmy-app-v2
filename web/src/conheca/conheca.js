// Movimento suave da pagina /conheca. Sem este arquivo a pagina funciona inteira, so que parada.
const html = document.documentElement;
const $$ = (seletor) => [...document.querySelectorAll(seletor)];

const parado = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Video: roda sozinho enquanto aparece na tela, e o botao pausa. Alguns celulares nao deixam
// video comecar sem toque (modo de pouca energia, pagina aberta dentro de outro aplicativo).
// Nesse caso entra a mesma cena em imagem animada, que nunca e bloqueada.
const video = document.querySelector('.film video');
const botao = document.querySelector('.film button');
let pausou = false;
let visivel = false;
let figura = null;
const figuraNaTela = () => Boolean(figura && figura.isConnected);
const rotulo = () => { botao.textContent = pausou ? 'Tocar' : 'Pausar'; };
const tiraFigura = () => {
  if (figuraNaTela()) figura.replaceWith(video);
};
const usaFigura = () => {
  if (pausou || figura) return;
  figura = new Image(video.width, video.height);
  figura.alt = video.getAttribute('aria-label');
  figura.onload = () => {
    if (!pausou && video.paused) video.replaceWith(figura);
  };
  figura.onerror = () => { pausou = true; rotulo(); };
  figura.src = video.dataset.figura;
};
const toca = () => {
  video.play().catch((erro) => { if (erro.name === 'NotAllowedError') usaFigura(); });
};
video.muted = true;
botao.addEventListener('click', () => {
  pausou = !pausou;
  if (pausou) {
    tiraFigura();
    video.pause();
  } else {
    // depois de um toque o video de verdade e permitido
    figura = null;
    toca();
  }
  rotulo();
});
botao.hidden = false;
rotulo();
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([i]) => {
    visivel = i.isIntersecting;
    if (figuraNaTela()) return;
    if (!visivel) video.pause();
    else if (!pausou) {
      toca();
      // sem erro e mesmo assim parado: alguns navegadores so ignoram o pedido
      setTimeout(() => { if (visivel && !pausou && video.paused) usaFigura(); }, 1500);
    }
  }, { threshold: 0.25 }).observe(video);
} else toca();

if (!parado && 'IntersectionObserver' in window) {
  html.classList.add('anda');

  // Trechos com data-p recebem --p enquanto estao na tela.
  const visiveis = new Set();
  const etapas = $$('.how li');
  let pedido = 0;
  const desenha = () => {
    pedido = 0;
    const altura = html.clientHeight;
    const medidas = [...visiveis].map((el) => [el, el.getBoundingClientRect()]);
    const chegou = etapas.map((li) => li.getBoundingClientRect().top < altura * 0.65);
    for (const [el, r] of medidas) {
      const p = Math.min(1, Math.max(0, (altura - r.top) / (altura + r.height)));
      el.style.setProperty('--p', p.toFixed(4));
    }
    etapas.forEach((li, i) => {
      li.classList.toggle('chegou', chegou[i]);
      li.classList.toggle('cheio', Boolean(chegou[i + 1]));
    });
  };
  const pede = () => { pedido ||= requestAnimationFrame(desenha); };
  const olho = new IntersectionObserver((itens) => {
    itens.forEach((i) => visiveis[i.isIntersecting ? 'add' : 'delete'](i.target));
    pede();
  }, { rootMargin: '20% 0px' });
  $$('[data-p]').forEach((el) => olho.observe(el));

  // Blocos que sobem uma vez, ao entrar na tela; os vizinhos entram um pouco depois.
  const entrada = new IntersectionObserver((itens) => itens.forEach((i) => {
    if (i.isIntersecting) { i.target.classList.add('on'); entrada.unobserve(i.target); }
  }), { rootMargin: '0px 0px -6% 0px' });
  $$('.kinds p, .flow h2, .flow li, .map h2, .map h2 + p, .map dl > div, .how h2, .how li, .feat h2, .feat dl > div, .price h2, .price li, .price .day, .price > .btn, .ask > *, details, .end h2, .end > .btn').forEach((el) => {
    el.classList.add('sobe');
    if (el.matches('.flow li, .price li')) el.style.setProperty('--espera', `${[...el.parentElement.children].indexOf(el) * 0.12}s`);
    entrada.observe(el);
  });

  addEventListener('scroll', pede, { passive: true });
  addEventListener('resize', pede);
  desenha();

  // Barra do celular: aparece quando nenhum outro botao de cadastro esta na tela.
  const barra = document.querySelector('.bar');
  const botoes = $$('.hero-text .btn, .price > .btn, .end > .btn');
  const vistos = botoes.map(() => false);
  const vigia = new IntersectionObserver((itens) => {
    itens.forEach((i) => { vistos[botoes.indexOf(i.target)] = i.isIntersecting; });
    barra.classList.toggle('on', !vistos.includes(true));
  });
  botoes.forEach((el) => vigia.observe(el));
}
