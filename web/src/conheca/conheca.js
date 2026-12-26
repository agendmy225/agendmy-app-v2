// Movimento suave da pagina /conheca. Sem este arquivo a pagina funciona inteira, so que parada.
const html = document.documentElement;
const $$ = (seletor) => [...document.querySelectorAll(seletor)];

const parado = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Video: roda sozinho enquanto aparece na tela. O botao pausa e, se o celular
// impedir o inicio automatico (modo de pouca energia), serve para tocar.
const video = document.querySelector('.film video');
const botao = document.querySelector('.film button');
let pausou = parado;
const rotulo = () => { botao.textContent = video.paused ? 'Tocar' : 'Pausar'; };
const toca = () => video.play().catch(rotulo);
video.muted = true;
if (parado) {
  video.autoplay = false;
  video.pause();
}
video.addEventListener('play', rotulo);
video.addEventListener('pause', rotulo);
botao.addEventListener('click', () => {
  pausou = !video.paused;
  if (pausou) video.pause();
  else toca();
});
botao.hidden = false;
rotulo();
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([i]) => {
    if (!i.isIntersecting) video.pause();
    else if (!pausou) toca();
  }, { threshold: 0.25 }).observe(video);
}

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
  $$('.kinds p, .film h2, .film p, .film figure, .flow h2, .flow li, .map h2, .map h2 + p, .map dl > div, .how h2, .how li, .feat h2, .feat dl > div, .price h2, .price li, .price > .btn, .faq h2, details, .end h2, .end .ctas').forEach((el) => {
    el.classList.add('sobe');
    if (el.matches('.flow li, .price li')) el.style.setProperty('--espera', `${[...el.parentElement.children].indexOf(el) * 0.12}s`);
    entrada.observe(el);
  });

  addEventListener('scroll', pede, { passive: true });
  addEventListener('resize', pede);
  desenha();
}
