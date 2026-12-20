// corrigir-acentos.js
// Coloca os acentos nos textos que aparecem na tela do app (mensagens, titulos, botoes).
// So mexe em textos de string e de JSX; nao mexe em comentarios, nomes, caminhos de import,
// nomes de telas e campos do banco. Textos usados em comparacao (=== 'X', case 'X') sao
// apenas listados no relatorio, porque o banco pode ter o valor sem acento.
// Uso:
//   node corrigir-acentos.js            -> so simula e gera acentos-relatorio.txt
//   node corrigir-acentos.js --aplicar  -> aplica as correcoes (com backup de cada arquivo)
const fs = require('fs');
const path = require('path');

let ts;
try {
  ts = require(path.join(process.cwd(), 'node_modules', 'typescript'));
} catch (e) {
  console.error('ERRO: rode na pasta do projeto (C:\\agendmy\\agendmy-app-v2), onde fica o node_modules.');
  process.exit(1);
}
const APPLY = process.argv.includes('--aplicar');

// palavra sem acento -> com acento (minusculas; maiusculas e iniciais sao tratadas sozinhas)
const W = {
  nao: 'não', ja: 'já', ate: 'até', voce: 'você', voces: 'vocês', tambem: 'também', porem: 'porém',
  apos: 'após', alem: 'além', atras: 'atrás', atraves: 'através', ola: 'olá', sao: 'são', estao: 'estão',
  sera: 'será', serao: 'serão', estara: 'estará', havera: 'haverá', contem: 'contém', tres: 'três',
  amanha: 'amanhã', sabado: 'sábado', sabados: 'sábados', terca: 'terça', inicio: 'início', mes: 'mês',
  horario: 'horário', horarios: 'horários', servico: 'serviço', servicos: 'serviços', calendario: 'calendário',
  comentario: 'comentário', comentarios: 'comentários', usuario: 'usuário', usuarios: 'usuários',
  proprietario: 'proprietário', proprietarios: 'proprietários', responsavel: 'responsável', responsaveis: 'responsáveis',
  funcionario: 'funcionário', funcionarios: 'funcionários', relatorio: 'relatório', relatorios: 'relatórios',
  periodo: 'período', periodos: 'períodos', minimo: 'mínimo', minima: 'mínima', maximo: 'máximo', maxima: 'máxima',
  unico: 'único', unica: 'única', ultimo: 'último', ultima: 'última', ultimos: 'últimos', ultimas: 'últimas',
  proximo: 'próximo', proxima: 'próxima', proximos: 'próximos', proximas: 'próximas', rapido: 'rápido',
  rapida: 'rápida', rapidamente: 'rapidamente', publico: 'público', publica: 'pública', basico: 'básico',
  basica: 'básica', gratis: 'grátis', grafico: 'gráfico', graficos: 'gráficos', estatistica: 'estatística',
  estatisticas: 'estatísticas', estetica: 'estética', saude: 'saúde', midia: 'mídia', midias: 'mídias',
  video: 'vídeo', videos: 'vídeos', portfolio: 'portfólio', conteudo: 'conteúdo', titulo: 'título', titulos: 'títulos',
  duvida: 'dúvida', duvidas: 'dúvidas', sugestao: 'sugestão', sugestoes: 'sugestões', avaliacao: 'avaliação',
  avaliacoes: 'avaliações', notificacao: 'notificação', notificacoes: 'notificações', configuracao: 'configuração',
  configuracoes: 'configurações', informacao: 'informação', informacoes: 'informações', descricao: 'descrição',
  localizacao: 'localização', regiao: 'região', regioes: 'regiões', promocao: 'promoção', promocoes: 'promoções',
  promocional: 'promocional', confirmacao: 'confirmação', solicitacao: 'solicitação', solicitacoes: 'solicitações',
  aprovacao: 'aprovação', atualizacao: 'atualização', atualizacoes: 'atualizações', sessao: 'sessão', sessoes: 'sessões',
  opcao: 'opção', opcoes: 'opções', permissao: 'permissão', permissoes: 'permissões', conexao: 'conexão',
  comissao: 'comissão', comissoes: 'comissões', gestao: 'gestão', versao: 'versão', visao: 'visão', duracao: 'duração',
  situacao: 'situação', operacao: 'operação', acao: 'ação', acoes: 'ações', atencao: 'atenção', cartao: 'cartão',
  cartoes: 'cartões', credito: 'crédito', debito: 'débito', metodo: 'método', metodos: 'métodos',
  experiencia: 'experiência', preferencia: 'preferência', preferencias: 'preferências', distancia: 'distância',
  frequencia: 'frequência', presenca: 'presença', ausencia: 'ausência', tolerancia: 'tolerância', agencia: 'agência',
  obrigatorio: 'obrigatório', obrigatoria: 'obrigatória', obrigatorios: 'obrigatórios', obrigatorias: 'obrigatórias',
  necessario: 'necessário', necessaria: 'necessária', temporario: 'temporário', diario: 'diário', diaria: 'diária',
  historico: 'histórico', analise: 'análise', medio: 'médio', politica: 'política', politicas: 'políticas',
  tecnico: 'técnico', tecnica: 'técnica', tecnicos: 'técnicos', tecnicas: 'técnicas', automatico: 'automático',
  automatica: 'automática', automaticamente: 'automaticamente', facil: 'fácil', dificil: 'difícil', util: 'útil',
  possivel: 'possível', impossivel: 'impossível', disponivel: 'disponível', disponiveis: 'disponíveis',
  indisponivel: 'indisponível', indisponiveis: 'indisponíveis', invalido: 'inválido', invalida: 'inválida',
  invalidos: 'inválidos', invalidas: 'inválidas', valido: 'válido', validos: 'válidos', publicacao: 'publicação',
  exclusao: 'exclusão', edicao: 'edição', alteracao: 'alteração', alteracoes: 'alterações', remocao: 'remoção',
  remarcacao: 'remarcação', concluido: 'concluído', concluida: 'concluída', concluidos: 'concluídos',
  concluidas: 'concluídas', excluido: 'excluído', excluida: 'excluída', preco: 'preço', precos: 'preços',
  orcamento: 'orçamento', endereco: 'endereço', enderecos: 'endereços', numero: 'número', numeros: 'números',
  aniversario: 'aniversário', genero: 'gênero', cobranca: 'cobrança', cobrancas: 'cobranças', licenca: 'licença',
  seguranca: 'segurança', mudanca: 'mudança', mudancas: 'mudanças', avancado: 'avançado', avancar: 'avançar',
  comecar: 'começar', comeca: 'começa', comecou: 'começou', organizacao: 'organização', saida: 'saída',
  negocio: 'negócio', negocios: 'negócios', comunicacao: 'comunicação', profissao: 'profissão', especifico: 'específico',
  especifica: 'específica', area: 'área', areas: 'áreas', pagina: 'página', paginas: 'páginas', codigo: 'código',
  codigos: 'códigos', proprio: 'próprio', propria: 'própria', proprios: 'próprios', proprias: 'próprias',
  agendavel: 'agendável', confiavel: 'confiável', possiveis: 'possíveis', visivel: 'visível', visiveis: 'visíveis',
  incrivel: 'incrível', automaticos: 'automáticos', critica: 'crítica', criticas: 'críticas', pratico: 'prático',
  pratica: 'prática', publicos: 'públicos', basicos: 'básicos', ultimo_: 'último', tolerancias: 'tolerâncias',
  descricoes: 'descrições', informe: 'informe', mensagem: 'mensagem', voltar: 'voltar', inicial: 'inicial',
  atualizado: 'atualizado', aplicacao: 'aplicação', indicacao: 'indicação', instrucao: 'instrução',
  instrucoes: 'instruções', reclamacao: 'reclamação', reclamacoes: 'reclamações', verificacao: 'verificação',
  autenticacao: 'autenticação', recuperacao: 'recuperação', redefinicao: 'redefinição', ligacao: 'ligação',
  satisfacao: 'satisfação', reputacao: 'reputação', classificacao: 'classificação', duracoes: 'durações',
  validacao: 'validação', importacao: 'importação', exportacao: 'exportação', transacao: 'transação',
  transacoes: 'transações', excecao: 'exceção', selecao: 'seleção', pagamento: 'pagamento', parametro: 'parâmetro',
  parametros: 'parâmetros', estabelecimento: 'estabelecimento', galeria: 'galeria', ola_: 'olá',
  ninguem: 'ninguém', alguem: 'alguém', anonimo: 'anônimo', anonima: 'anônima', porque_: 'porque',
};
delete W.ultimo_; delete W.ola_; delete W.porque_;
Object.keys(W).forEach((k) => { if (W[k] === k) { delete W[k]; } });

const caseLike = (orig, repl) => {
  if (orig === orig.toUpperCase() && orig.length > 1) {
    return repl.toUpperCase();
  }
  if (orig[0] === orig[0].toUpperCase()) {
    return repl[0].toUpperCase() + repl.slice(1);
  }
  return repl;
};

// troca as palavras de um trecho de texto (respeita escapes tipo \n)
const fixText = (text) => {
  let out = '';
  let last = 0;
  const re = /[A-Za-zÀ-ÿ]+/g;
  let m;
  while ((m = re.exec(text))) {
    let start = m.index;
    let w = m[0];
    if (start > 0 && text[start - 1] === '\\') {
      start += 1;
      w = w.slice(1);
    }
    if (!w) {
      continue;
    }
    const before = start > 0 ? text[start - 1] : '';
    const after = text[start + w.length] || '';
    if (before === '_' || before === '@' || after === '_') {
      continue;
    }
    const isUpper = w === w.toUpperCase();
    const isCap = !isUpper && w[0] === w[0].toUpperCase() && w.slice(1) === w.slice(1).toLowerCase();
    const isLower = w === w.toLowerCase();
    if (!(isUpper || isCap || isLower)) {
      continue;
    }
    const repl = W[w.toLowerCase()];
    if (!repl) {
      continue;
    }
    out += text.slice(last, start) + caseLike(w, repl);
    last = start + w.length;
  }
  out += text.slice(last);
  // "esta" so vira "está" depois de "não"/"você"/"ele"/"ela" (nos outros casos e ambiguo)
  return out.replace(/\b(não|Não|NÃO|você|Você|ele|ela|Ele|Ela) esta\b/g, (m, a) => a + ' está')
    .replace(/\b(não|Não|você|Você) estao\b/g, (m, a) => a + ' estão');
};

const SKIP_CALLS = new Set(['collection', 'doc', 'where', 'orderBy', 'navigate', 'push', 'replace', 'reset',
  'getItem', 'setItem', 'removeItem', 'require', 'ref', 'httpsCallable', 'addEventListener', 'emit', 'on',
  'query', 'startsWith', 'endsWith', 'includes', 'indexOf', 'split', 'get', 'set', 'has']);
const COMPARE = new Set([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken]);

// campos cujo valor costuma ir para o banco ou ser comparado (nao sao texto de tela)
const DATA_FIELDS = new Set(['id', 'type', 'status', 'key', 'value', 'role', 'userType', 'category', 'method',
  'paymentMethod', 'screen', 'route', 'kind', 'code', 'slug', 'mediaType', 'icon']);
const looksLikeMarkup = (s) => /[<>{};]|=\"|<\/|\bfunction\b|=>/.test(s);
const looksLikeIdentifier = (s) => !/\s/.test(s) && (/[_./:#@\\]/.test(s) || /[a-z][A-Z]/.test(s) || /^-|-$|[a-z]-[a-z]/.test(s));

const COMPARED = new Set();
const changes = [];
const skipped = [];
let filesChanged = 0;

const processFile = (file) => {
  const src = fs.readFileSync(file, 'utf8');
  const kind = /\.tsx$/.test(file) ? ts.ScriptKind.TSX : /\.ts$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, kind);
  const edits = [];

  const lineOf = (pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;

  const visit = (node) => {
    const k = node.kind;
    const isStr = k === ts.SyntaxKind.StringLiteral || k === ts.SyntaxKind.NoSubstitutionTemplateLiteral;
    const isTpl = k === ts.SyntaxKind.TemplateHead || k === ts.SyntaxKind.TemplateMiddle || k === ts.SyntaxKind.TemplateTail;
    const isJsx = k === ts.SyntaxKind.JsxText;
    if (isStr || isTpl || isJsx) {
      const start = isJsx ? node.pos : node.getStart(sf);
      const end = node.end;
      const raw = src.slice(start, end);
      const fixed = fixText(raw);
      if (fixed !== raw) {
        const p = node.parent;
        let reason = '';
        if (isStr) {
          const value = node.text;
          if (p && (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p))) {
            reason = 'import';
          } else if (p && ts.isLiteralTypeNode(p)) {
            reason = 'tipo';
          } else if (p && (ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isPropertyDeclaration(p) ||
              ts.isEnumMember(p) || ts.isMethodDeclaration(p)) && p.name === node) {
            reason = 'nome de campo';
          } else if (p && ts.isElementAccessExpression(p)) {
            reason = 'nome de campo';
          } else if (p && ts.isBinaryExpression(p) && COMPARE.has(p.operatorToken.kind)) {
            reason = 'comparacao';
          } else if (p && ts.isCaseClause(p)) {
            reason = 'comparacao (case)';
          } else if (p && ts.isCallExpression(p) && p.arguments.includes(node)) {
            const callee = p.expression;
            const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : '';
            if (SKIP_CALLS.has(name)) {
              reason = 'argumento de ' + name;
            }
          } else if (p && ts.isJsxAttribute(p) && ['name', 'testID', 'nativeID', 'key', 'id'].includes(p.name.getText(sf))) {
            reason = 'atributo ' + p.name.getText(sf);
          }
          if (!reason && p && ts.isPropertyAssignment(p) && p.initializer === node &&
              DATA_FIELDS.has(p.name.getText(sf).replace(/['"]/g, ''))) {
            reason = 'valor do campo ' + p.name.getText(sf);
          }
          if (!reason && looksLikeIdentifier(value)) {
            reason = 'parece identificador';
          }
          if (!reason && !/\s/.test(value) && value === value.toLowerCase()) {
            reason = 'valor de dado (uma palavra minuscula)';
          }
        }
        const inner = raw.replace(/^[`'"}]/, '').replace(/(\$\{|[`'"])$/, '');
        if (!reason && isTpl && !/\s/.test(inner) && /[\/_.]/.test(inner)) {
          reason = 'caminho de arquivo';
        }
        if (!reason && isStr && !/\s/.test(node.text) && node.text === node.text.toUpperCase()) {
          reason = 'valor de dado (uma palavra maiuscula)';
        }
        if (!reason && isStr && COMPARED.has(node.text)) {
          reason = 'mesmo texto usado em comparacao';
        }
        if (!reason && (isStr || isTpl) && looksLikeMarkup(inner)) {
          reason = 'html/codigo dentro do texto';
        }
        const shortRaw = raw.replace(/\s+/g, ' ').trim().slice(0, 90);
        const shortFixed = fixed.replace(/\s+/g, ' ').trim().slice(0, 90);
        if (reason) {
          skipped.push(file + ':' + lineOf(start) + '  [' + reason + ']  ' + shortRaw);
        } else {
          edits.push({ start, end, text: fixed });
          changes.push(file + ':' + lineOf(start) + '  ' + shortRaw + '  ->  ' + shortFixed);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  if (edits.length && APPLY) {
    edits.sort((a, b) => b.start - a.start);
    let out = src;
    edits.forEach((e) => { out = out.slice(0, e.start) + e.text + out.slice(e.end); });
    fs.copyFileSync(file, file + '.bak-acentos-' + STAMP);
    fs.writeFileSync(file, out, 'utf8');
  }
  if (edits.length) {
    filesChanged += 1;
  }
};

const STAMP = Date.now();
const files = [];
const walk = (dir) => {
  if (!fs.existsSync(dir)) {
    return;
  }
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'node_modules') {
        walk(full);
      }
    } else if (/\.(ts|tsx)$/.test(e.name) && !/\.bak|\.backup|\.d\.ts$/.test(e.name)) {
      files.push(full);
    }
  }
};
walk('src');
// so o app (as funcoes do servidor ficam de fora para nao precisar publicar de novo)
['App.tsx'].forEach((f) => { if (fs.existsSync(f)) { files.push(f); } });

// 1a passada: textos usados em comparacao em qualquer arquivo nao mudam em lugar nenhum
files.forEach((file) => {
  const src = fs.readFileSync(file, 'utf8');
  const kind = /\.tsx$/.test(file) ? ts.ScriptKind.TSX : /\.ts$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, kind);
  const visit = (node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const p = node.parent;
      if (p && ((ts.isBinaryExpression(p) && COMPARE.has(p.operatorToken.kind)) || ts.isCaseClause(p) || ts.isLiteralTypeNode(p))) {
        COMPARED.add(node.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
});
files.forEach(processFile);

const report = [
  'Correcao de acentos - ' + (APPLY ? 'APLICADO' : 'SIMULACAO (nada foi alterado)'),
  '',
  'Alteracoes (' + changes.length + ' textos em ' + filesChanged + ' arquivos):',
  ...changes,
  '',
  'Nao alterados de proposito (' + skipped.length + '):',
  ...skipped,
].join('\r\n');
fs.writeFileSync('acentos-relatorio.txt', report, 'utf8');

console.log((APPLY ? 'Aplicado: ' : 'Simulacao: ') + changes.length + ' textos em ' + filesChanged + ' arquivos.');
console.log('Nao alterados de proposito: ' + skipped.length + ' (estao no fim do relatorio).');
console.log('Relatorio: acentos-relatorio.txt');
if (!APPLY) {
  console.log('');
  console.log('Confira o relatorio e, se estiver ok, rode:  node corrigir-acentos.js --aplicar');
}
