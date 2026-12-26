// Efeitos de rolagem da pagina /conheca. Sem este arquivo a pagina funciona inteira, so que parada.
const html = document.documentElement;
const $$ = (seletor, base = document) => [...base.querySelectorAll(seletor)];
const limite = (n) => Math.min(1, Math.max(0, n));

if (!matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
  const flow = document.querySelector('.flow');
  const passos = $$('li', flow);

  // Um celular so para os tres passos: as telas saem da lista e ficam empilhadas nele.
  const fones = document.createElement('div');
  fones.className = 'phones';
  fones.innerHTML = '<figure class="phone"><div></div></figure>';
  const telas = passos.map((li) => {
    const img = li.querySelector('img');
    img.loading = 'eager';
    fones.querySelector('div').append(img);
    li.querySelector('figure').remove();
    return img;
  });
  flow.querySelector('ol').removeAttribute('tabindex');
  flow.querySelector('.stage').append(fones);
  html.classList.add('anda');

  const palavras = $$('.kinds span');
  const pinos = $$('.pin');
  const cidade = document.querySelector('.city');
  const etapas = $$('.how li');
  const trechos = $$('[data-p]');
  const visiveis = new Set();

  const extras = {
    kinds: (p) => palavras.forEach((el, i) => el.classList.toggle('on', p > 0.2 + (i / palavras.length) * 0.35)),
    flow: (p) => {
      const atual = Math.min(2, Math.floor(p * 3));
      passos.forEach((li, i) => {
        const q = limite(p * 3 - i);
        li.classList.toggle('on', i === atual);
        telas[i].classList.toggle('on', i === atual);
        li.style.setProperty('--q', q.toFixed(3));
        // a tela para um pouco no comeco e no fim, para dar tempo de ler
        telas[i].style.setProperty('--q', limite((q - 0.25) / 0.5).toFixed(3));
      });
    },
    map: (p, altura) => {
      const r = cidade.parentElement.getBoundingClientRect();
      const abre = limite((altura - r.top) / (altura * 0.75));
      cidade.style.setProperty('--abre', abre.toFixed(3));
      pinos.forEach((el, i) => el.classList.toggle('on', abre > 0.45 + i * 0.06));
    },
    how: (p, altura) => {
      const cheios = etapas.map((li) => li.getBoundingClientRect().top < altura * 0.62);
      etapas.forEach((li, i) => {
        li.classList.toggle('on', cheios[i]);
        li.classList.toggle('cheio', Boolean(cheios[i + 1]));
      });
    },
  };

  let pedido = 0;
  const desenha = () => {
    pedido = 0;
    const altura = html.clientHeight;
    html.style.setProperty('--lido', limite(scrollY / (html.scrollHeight - altura)).toFixed(4));
    const medidas = [...visiveis].map((el) => [el, el.getBoundingClientRect()]);
    for (const [el, r] of medidas) {
      const modo = el.dataset.p;
      const p = limite(
        modo === 'sai' ? -r.top / r.height : modo === 'prende' ? -r.top / (r.height - altura) : (altura - r.top) / (altura + r.height),
      );
      el.style.setProperty('--p', p.toFixed(4));
      extras[el.classList[0]]?.(p, altura);
    }
  };
  const pede = () => { pedido ||= requestAnimationFrame(desenha); };

  const olho = new IntersectionObserver((itens) => {
    itens.forEach((i) => visiveis[i.isIntersecting ? 'add' : 'delete'](i.target));
    pede();
  }, { rootMargin: '20% 0px' });
  trechos.forEach((el) => olho.observe(el));

  const entrada = new IntersectionObserver((itens) => itens.forEach((i) => {
    if (i.isIntersecting) { i.target.classList.add('on'); entrada.unobserve(i.target); }
  }), { rootMargin: '0px 0px -8% 0px' });
  $$('.map > div > *, .how h2, .feat h2, .feat dl > div, .price h2, .price li, .faq h2, details, .end h2, .end .ctas').forEach((el) => {
    el.classList.add('sobe');
    entrada.observe(el);
  });

  addEventListener('scroll', pede, { passive: true });
  addEventListener('resize', pede);
  desenha();
}
