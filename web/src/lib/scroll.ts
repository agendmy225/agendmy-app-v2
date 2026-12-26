// Rolagem da pagina.
// No iPhone, com o site aberto pela Tela de Inicio, o iOS as vezes desloca o que e "position: fixed"
// enquanto a janela rola, e a barra de baixo sobe para o meio da tela. Nesse caso (classe "ios-app"
// no <html>, ver styles.css) a janela fica parada e quem rola e o <body>: a barra nao tem como sair do lugar.
import { isIOS, isStandalone } from '../components/InstallBanner';

/** Volta ao topo, seja a janela ou o <body> que rola. */
export const scrollToTop = () => {
  window.scrollTo(0, 0);
  document.body.scrollTop = 0;
};

const isTyping = () => !!document.activeElement?.matches('input, textarea, select, [contenteditable="true"]');

export const setupIosAppScroll = () => {
  if (!isIOS() || !isStandalone()) return;
  document.documentElement.classList.add('ios-app');
  // o teclado empurra a janela para cima e o iOS nem sempre a devolve ao fechar
  document.addEventListener('focusout', () => {
    window.setTimeout(() => {
      if (!isTyping()) window.scrollTo(0, 0);
    }, 100);
  });
};
