// patch-admin-backbutton.js
// Adiciona um botao de voltar (seta) no cabecalho do Painel Admin,
// para o usuario sair da tela com um toque (alem do gesto de arrastar).
//
// Uso: node patch-admin-backbutton.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/admin/AdminPanelScreen.tsx');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;
fs.writeFileSync(FILE + '.bak-backbtn-' + Date.now(), original, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';
let changes = [];

// 1) Trocar o header: envolver o conteudo atual e adicionar a seta de voltar.
//    Header atual:
//      <View style={styles.header}>
//        <Icon name="admin-panel-settings" size={32} color={colors.white} />
//        <Text style={styles.headerTitle}>Painel Admin</Text>
//        <Text style={styles.headerSubtitle}>Controle geral do AgendMy</Text>
//      </View>
{
  const anchor =
    `      <View style={styles.header}>${eol}` +
    `        <Icon name="admin-panel-settings" size={32} color={colors.white} />${eol}` +
    `        <Text style={styles.headerTitle}>Painel Admin</Text>${eol}` +
    `        <Text style={styles.headerSubtitle}>Controle geral do AgendMy</Text>${eol}` +
    `      </View>`;

  const replacement =
    `      <View style={styles.header}>${eol}` +
    `        <TouchableOpacity${eol}` +
    `          style={styles.backIcon}${eol}` +
    `          onPress={() => navigation.goBack()}${eol}` +
    `          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}${eol}` +
    `        >${eol}` +
    `          <Icon name="arrow-back" size={26} color={colors.white} />${eol}` +
    `        </TouchableOpacity>${eol}` +
    `        <Icon name="admin-panel-settings" size={32} color={colors.white} />${eol}` +
    `        <Text style={styles.headerTitle}>Painel Admin</Text>${eol}` +
    `        <Text style={styles.headerSubtitle}>Controle geral do AgendMy</Text>${eol}` +
    `      </View>`;

  if (content.includes('styles.backIcon')) {
    console.log('  (botao de voltar ja presente)');
  } else if (content.includes(anchor)) {
    content = content.replace(anchor, replacement);
    changes.push('seta de voltar no header');
  } else {
    console.warn('  AVISO: anchor do header nao bateu');
  }
}

// 2) Adicionar o estilo backIcon (apos o estilo "header: {")
{
  const anchor =
    `  header: {${eol}` +
    `    padding: 24,${eol}` +
    `    backgroundColor: colors.primary,${eol}` +
    `    alignItems: 'center',${eol}` +
    `  },`;

  const replacement =
    `  header: {${eol}` +
    `    padding: 24,${eol}` +
    `    backgroundColor: colors.primary,${eol}` +
    `    alignItems: 'center',${eol}` +
    `  },${eol}` +
    `  backIcon: {${eol}` +
    `    position: 'absolute',${eol}` +
    `    top: 24,${eol}` +
    `    left: 16,${eol}` +
    `    zIndex: 2,${eol}` +
    `  },`;

  if (content.includes('backIcon: {')) {
    console.log('  (estilo backIcon ja presente)');
  } else if (content.includes(anchor)) {
    content = content.replace(anchor, replacement);
    changes.push('estilo backIcon');
  } else {
    console.warn('  AVISO: anchor do estilo header nao bateu');
  }
}

if (content === original) {
  console.log('\nNenhuma mudanca aplicada.');
  process.exit(1);
}
fs.writeFileSync(FILE, content, 'utf8');
console.log('\n=== MUDANCAS ===');
changes.forEach(c => console.log('  + ' + c));
console.log('\nSalvo. Rode npx tsc --noEmit para validar.');
