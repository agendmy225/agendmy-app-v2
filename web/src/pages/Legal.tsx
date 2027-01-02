// Termos de Uso (/termos) e Politica de Privacidade (/privacidade).
// Ao mudar o que o site coleta, para quem envia ou como cobra, atualize aqui e em lib/legal.ts.
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MI } from '../components/ui';
import { COMPANY, LEGAL_DATE } from '../lib/legal';

const Mail = () => <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>;
// sem os dados da empresa em lib/legal.ts, diz so o que e verdade hoje
const Responsible = () => (COMPANY.name && COMPANY.document && COMPANY.address ? (
  <ul>
    <li><b>Responsável:</b> {COMPANY.name}</li>
    <li><b>CNPJ:</b> {COMPANY.document}</li>
    <li><b>Endereço:</b> {COMPANY.address}</li>
    <li><b>E-mail:</b> <Mail /></li>
  </ul>
) : (
  <>
    <p>O AgendMy está em fase de testes e a empresa responsável ainda será aberta. O nome, o CNPJ e o endereço dela vão aparecer aqui antes da abertura ao público.</p>
    <p>Para falar com a gente, escreva para <Mail />.</p>
  </>
));

export const TermsText = () => (
  <div className="legal">
    <p className="legal-date">Valem desde {LEGAL_DATE}.</p>
    <p>Estes termos são o acordo entre você e o AgendMy. Ao criar uma conta, você concorda com eles. O uso dos seus dados está explicado na Política de Privacidade.</p>

    <h2>1. Quem somos</h2>
    <Responsible />

    <h2>2. O que o AgendMy faz</h2>
    <p>O AgendMy é um site onde clientes encontram estabelecimentos e marcam horários, e onde donos e profissionais cuidam da agenda.</p>
    <p>O serviço marcado (corte, banho, massagem e outros) é prestado pelo estabelecimento. É ele quem define preços, horários e profissionais, e quem responde pela qualidade do atendimento. O AgendMy aproxima os dois lados, mas não participa do atendimento. O AgendMy responde pelo funcionamento do site e pelos serviços que ele mesmo presta. Nada aqui diminui os direitos que a lei garante ao consumidor.</p>

    <h2>3. Sua conta</h2>
    <ul>
      <li>Para criar uma conta, você precisa ter 18 anos ou mais. Para atender um menor de idade, o pai, a mãe ou o responsável marca o horário na própria conta.</li>
      <li>Informe dados verdadeiros e mantenha o telefone e o e-mail atualizados.</li>
      <li>Não passe sua senha para ninguém. Se achar que alguém entrou na sua conta, troque a senha e fale com o suporte.</li>
      <li>A conta é pessoal: tenha só uma de cada tipo (cliente, proprietário ou profissional) e não venda nem empreste.</li>
      <li>Quem cadastra um estabelecimento confirma que pode representá-lo.</li>
    </ul>

    <h2>4. Regras para clientes</h2>
    <ul>
      <li>A conta de cliente é gratuita.</li>
      <li>O agendamento é um pedido. Ele só está garantido quando aparece como <b>Confirmado</b>.</li>
      <li>O pagamento do atendimento é feito direto ao estabelecimento. O AgendMy não recebe esse dinheiro.</li>
      <li>Cada estabelecimento define o prazo para cancelar e se cobra taxa por cancelamento em cima da hora ou por falta. Essa regra aparece antes de você confirmar.</li>
      <li>Se não puder ir, cancele antes. Quem falta ou cancela em cima da hora muitas vezes pode ter a conta limitada, com aviso.</li>
      <li>Problemas com o atendimento, como troca, refação ou devolução, são resolvidos com o estabelecimento. Se precisar, fale também com o nosso suporte.</li>
    </ul>

    <h2>5. Regras para estabelecimentos e profissionais</h2>
    <ul>
      <li>Mantenha serviços, preços, horários e endereço corretos, e cumpra o que foi confirmado.</li>
      <li>Tenha as licenças e os registros que a sua atividade exige.</li>
      <li>Cuide dos impostos, das notas fiscais e dos pagamentos da sua equipe. Isso é responsabilidade do estabelecimento.</li>
      <li>Responda às reclamações dos clientes sobre o atendimento e procure resolver.</li>
      <li>Use os dados dos clientes só para atender e falar sobre os agendamentos. Não venda, não repasse e não use para outro fim sem a autorização deles. O estabelecimento também responde pela proteção desses dados.</li>
      <li>Para pôr um profissional na página, tenha a autorização dele para usar nome e foto.</li>
      <li>Taxas de cancelamento ou falta só podem ser cobradas se estiverem na regra mostrada ao cliente, e têm de ser justas.</li>
    </ul>

    <h2>6. Mensalidade dos estabelecimentos</h2>
    <ul>
      <li><b>Teste:</b> os primeiros 30 dias são grátis, sem precisar de cartão.</li>
      <li><b>Preço:</b> R$ 39,90 por mês nas 2 primeiras mensalidades e R$ 59,90 por mês depois. O valor também aparece em Minha Assinatura antes de você pagar.</li>
      <li><b>Cartão:</b> a cobrança se repete sozinha todo mês, até você cancelar. Quem cadastra o cartão durante o teste só é cobrado quando o teste termina.</li>
      <li><b>Pix:</b> você gera um código a cada mês. Nada é cobrado sozinho.</li>
      <li><b>Quem processa:</b> os pagamentos passam pelo Mercado Pago. O AgendMy não vê nem guarda os dados do seu cartão.</li>
      <li><b>Atraso:</b> há 5 dias de tolerância. Depois disso, o estabelecimento deixa de aparecer para os clientes até o pagamento ser feito. Os dados não são apagados por causa do atraso.</li>
      <li><b>Mudança de preço:</b> avisamos com pelo menos 30 dias de antecedência. Se não concordar, você pode cancelar antes de o novo preço valer.</li>
    </ul>

    <h2>7. Cancelamento e dinheiro de volta</h2>
    <ul>
      <li>Não há fidelidade nem multa. Para cancelar o cartão, abra <b>Meu Negócio</b>, <b>Minha Assinatura</b> e toque em <b>Cancelar cobrança no cartão</b>. No Pix, basta não gerar o próximo código.</li>
      <li>Depois de cancelar, seu estabelecimento continua aparecendo até o fim do período já pago.</li>
      <li>Você pode desistir em até 7 dias depois de pagar a primeira mensalidade e receber todo o valor de volta. Peça pelo suporte do site ou pelo e-mail <Mail />. Confirmamos o pedido e devolvemos pelo mesmo meio de pagamento.</li>
      <li>Cobrança errada ou repetida é devolvida a qualquer tempo.</li>
    </ul>

    <h2>8. Avaliações, fotos e mensagens</h2>
    <ul>
      <li>Só avalia quem foi atendido. A avaliação aparece com o seu nome, depois de aprovada pelo estabelecimento, que também pode responder.</li>
      <li>O estabelecimento não pode recusar uma avaliação só porque ela é negativa. Se isso acontecer, avise o suporte.</li>
      <li>Uma avaliação pode ser recusada ou tirada do ar se for falsa, tiver ofensa, discriminação, propaganda ou dados pessoais de alguém.</li>
      <li>Não é permitido pagar ou dar vantagem em troca de avaliação, nem pressionar o cliente para mudar ou apagar a dele.</li>
      <li>O que você publica continua sendo seu. Você autoriza o AgendMy a mostrar esse conteúdo no site, sem custo, enquanto ele estiver publicado.</li>
      <li>Publique só o que é seu ou que você tem autorização para usar. Fotos de clientes só com a permissão deles.</li>
    </ul>

    <h2>9. O que não é permitido</h2>
    <ul>
      <li>Criar contas, agendamentos ou avaliações falsas.</li>
      <li>Ofender, ameaçar, discriminar ou enganar outras pessoas.</li>
      <li>Oferecer serviços ou publicar conteúdo proibidos por lei.</li>
      <li>Tentar invadir, copiar em massa ou atrapalhar o funcionamento do site.</li>
    </ul>
    <p>Para denunciar um conteúdo ou uma conta, use o suporte do site ou o e-mail <Mail />.</p>

    <h2>10. Suspensão e encerramento</h2>
    <ul>
      <li>Você pode pedir o encerramento da sua conta quando quiser, pelo suporte ou por e-mail.</li>
      <li>Podemos tirar um conteúdo do ar ou suspender uma conta que descumpra estes termos ou a lei. Avisamos o motivo e você pode contestar pelo suporte. Em casos graves, a suspensão pode vir antes do aviso.</li>
      <li>Se encerrarmos a conta de um estabelecimento sem culpa dele, devolvemos a parte da mensalidade que não foi usada.</li>
    </ul>

    <h2>11. Funcionamento do site</h2>
    <p>Trabalhamos para manter o site no ar, mas ele pode parar por manutenção, falha de internet ou de empresas que usamos. Lembretes e notificações são uma ajuda e podem não chegar: confira seus horários em Agendamentos.</p>

    <h2>12. Mudanças nestes termos</h2>
    <p>Podemos atualizar estes termos. A data no começo mostra a versão atual. Mudanças importantes são avisadas no site com pelo menos 15 dias de antecedência. Se não concordar, você pode encerrar a conta antes. Quem continua usando o site depois dessa data aceita a nova versão.</p>

    <h2>13. Lei e solução de problemas</h2>
    <p>Vale a lei brasileira. Fale primeiro com o nosso suporte, que tentamos resolver. Você também pode procurar o Procon ou a Justiça. O consumidor pode entrar com a ação na cidade onde mora.</p>
  </div>
);

export const PrivacyText = () => (
  <div className="legal">
    <p className="legal-date">Vale desde {LEGAL_DATE}.</p>
    <p>Esta política explica quais dados o AgendMy usa, para quê, com quem compartilha e como você pode pedir para ver, corrigir ou apagar os seus. Ela segue a Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).</p>

    <h2>1. Quem cuida dos seus dados</h2>
    <Responsible />
    <p>Esse e-mail é o canal para qualquer assunto sobre seus dados. Quando você agenda, o estabelecimento também recebe seus dados e responde pelo uso que faz deles.</p>

    <h2>2. Quais dados usamos</h2>
    <ul>
      <li><b>Conta:</b> nome, e-mail, celular, foto de perfil (se você colocar) e tipo de conta. A senha fica protegida no sistema de login do Google, e ninguém do AgendMy consegue ver qual é.</li>
      <li><b>Agendamentos:</b> estabelecimento, serviço, profissional, data, hora, preço e situação.</li>
      <li><b>Endereço do cliente:</b> só quando você pede leva e traz ou atendimento em casa.</li>
      <li><b>Localização do aparelho:</b> só se você permitir. Serve para mostrar o que está perto de você. Ela fica guardada no seu aparelho, não no nosso banco de dados.</li>
      <li><b>Uso do site:</b> favoritos, avaliações, mensagens e conversas com o suporte.</li>
      <li><b>Notificações:</b> se você ativar, um código do aparelho e o tipo de navegador.</li>
      <li><b>Estabelecimento:</b> nome, telefone, e-mail, endereço, fotos, serviços, preços, equipe e relatórios.</li>
      <li><b>Profissional:</b> nome, foto, horários, apresentação, Instagram e fotos de trabalhos.</li>
      <li><b>Mensalidade do dono:</b> valor, data, forma de pagamento e situação. O CPF ou CNPJ digitado para gerar o Pix vai só para o Mercado Pago. Os dados do cartão são digitados na página do Mercado Pago e não passam por nós.</li>
      <li><b>Dados técnicos:</b> ao abrir o site, seu aparelho envia informações como endereço IP e navegador às empresas que o mantêm no ar.</li>
    </ul>
    <p>Não pedimos dados de saúde, religião ou outros dados sensíveis. Evite escrever esse tipo de informação nas mensagens e avaliações.</p>

    <h2>3. Para que usamos</h2>
    <ul>
      <li><b>Para prestar o serviço que você pediu:</b> criar sua conta, marcar horários, enviar lembretes sobre eles, permitir conversas e cobrar a mensalidade dos donos.</li>
      <li><b>Com a sua permissão:</b> usar a localização e enviar notificações para o aparelho, sobre seus horários e novidades do AgendMy. Você pode desligar quando quiser.</li>
      <li><b>Por interesse legítimo:</b> evitar fraudes, manter o site seguro, mostrar avaliações, dar suporte e entender os números gerais de uso.</li>
      <li><b>Para cumprir a lei:</b> guardar o que for obrigatório e responder a autoridades.</li>
    </ul>
    <p>Não vendemos seus dados e hoje não usamos ferramentas de propaganda que acompanham você na internet. Se isso mudar, esta política será atualizada antes.</p>

    <h2>4. Quem pode ver</h2>
    <ul>
      <li><b>Todos que abrem o site:</b> os dados do estabelecimento (incluindo telefone, e-mail e endereço), a página dos profissionais e as avaliações, com o nome de quem avaliou.</li>
      <li><b>O estabelecimento e o profissional que atendem você:</b> seu nome, e-mail, celular, os dados do agendamento e o endereço, quando você pede atendimento em casa ou leva e traz.</li>
      <li><b>A equipe do AgendMy:</b> os dados necessários para dar suporte, resolver problemas e cuidar da segurança.</li>
      <li><b>Autoridades:</b> quando a lei ou a Justiça exigir.</li>
    </ul>

    <h2>5. Empresas que nos ajudam</h2>
    <ul>
      <li><b>Google (Firebase):</b> hospedagem, login, banco de dados, fotos e notificações.</li>
      <li><b>Mercado Pago:</b> pagamento da mensalidade dos donos. Recebe e-mail, CPF ou CNPJ e dados do pagamento.</li>
      <li><b>OpenStreetMap:</b> mapas. Recebe o ponto do mapa ou o endereço pesquisado e, se você permitir a localização, as coordenadas, para descobrir sua cidade e rua.</li>
      <li><b>ViaCEP:</b> recebe o CEP digitado para completar o endereço.</li>
      <li><b>Apple, Google e outros navegadores:</b> entregam as notificações no seu aparelho.</li>
    </ul>
    <p>Links para WhatsApp, Instagram e Google Maps abrem serviços de outras empresas, que têm as próprias políticas.</p>

    <h2>6. Dados fora do Brasil</h2>
    <p>O banco de dados principal fica em São Paulo. Algumas dessas empresas, como o Google e o OpenStreetMap, também tratam dados em outros países, como os Estados Unidos e países da Europa, para oferecer login, hospedagem, notificações e mapas, e só pelo tempo necessário para isso. Essas transferências seguem as regras da LGPD. Para saber mais sobre elas, escreva para <Mail />.</p>

    <h2>7. Dados guardados no seu aparelho</h2>
    <p>O site guarda no navegador o que precisa para funcionar: manter você conectado, lembrar sua cidade, abrir mais rápido e mostrar dados recentes sem internet. Você pode apagar tudo nas configurações do navegador. Nesse caso, vai precisar entrar na conta de novo.</p>

    <h2>8. Por quanto tempo guardamos</h2>
    <ul>
      <li>Guardamos seus dados enquanto sua conta existir.</li>
      <li>Quando você pede para apagar a conta, apagamos seus dados ou tiramos deles o que identifica você.</li>
      <li>Podemos manter só o que a lei exige ou o que for preciso para evitar fraudes e para defesa em processos, como registros de pagamento, e só pelo tempo necessário.</li>
    </ul>

    <h2>9. Seus direitos</h2>
    <p>Você pode, sem pagar nada:</p>
    <ul>
      <li>saber se usamos seus dados e receber uma cópia;</li>
      <li>corrigir dados errados (nome, celular, e-mail e foto você muda em Editar Perfil);</li>
      <li>pedir para apagar, bloquear ou tornar anônimos dados desnecessários;</li>
      <li>levar seus dados para outro serviço;</li>
      <li>saber com quem compartilhamos;</li>
      <li>retirar uma permissão ou se opor a um uso;</li>
      <li>reclamar na Autoridade Nacional de Proteção de Dados (ANPD) ou no Procon.</li>
    </ul>
    <p>Peça pelo suporte do site ou pelo e-mail <Mail />. Respondemos em até 15 dias. Podemos confirmar sua identidade antes, para proteger sua conta.</p>

    <h2>10. Como protegemos</h2>
    <p>A conexão com o site é criptografada, o acesso aos dados segue regras por tipo de conta e o acesso da equipe é limitado. Nenhum sistema é totalmente livre de falhas. Se houver um incidente que possa trazer risco importante para você, avisaremos você e a ANPD.</p>

    <h2>11. Menores de 18 anos</h2>
    <p>As contas são para maiores de 18 anos. Se soubermos que um menor criou uma conta, vamos encerrá-la e apagar os dados. Pais e responsáveis podem nos avisar pelo e-mail <Mail />.</p>

    <h2>12. Mudanças nesta política</h2>
    <p>A data no começo mostra a versão atual. Mudanças importantes são avisadas no site com pelo menos 15 dias de antecedência.</p>
  </div>
);

const LegalPage = ({ title, children, other }: { title: string; children: ReactNode; other: [string, string] }) => {
  const nav = useNavigate();
  return (
    <>
      <div className="screen-header" style={{ background: '#fff' }}>
        <button aria-label="Voltar" onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav('/'))}><MI n="arrow-back" /></button>
        <h1>{title}</h1>
      </div>
      <div className="form-page">
        {children}
        <p className="legal-other"><Link className="link-btn" to={other[0]} replace>{other[1]}</Link></p>
      </div>
    </>
  );
};

export const Terms = () => <LegalPage title="Termos de Uso" other={['/privacidade', 'Ver a Política de Privacidade']}><TermsText /></LegalPage>;
export const Privacy = () => <LegalPage title="Política de Privacidade" other={['/termos', 'Ver os Termos de Uso']}><PrivacyText /></LegalPage>;
