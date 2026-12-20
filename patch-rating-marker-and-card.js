// patch-rating-marker-and-card.js
// 1) LeafletMap.tsx: insere a LOGICA do badge de rating no JS do marker
//    (o patch anterior so detectou o CSS e nao inseriu o JS).
// 2) HomeScreen.tsx: adiciona estrela + nota no card (renderInfoCard).
//
// Uso: node patch-rating-marker-and-card.js

const fs = require('fs');
const path = require('path');

// ============================================================
// 1) LeafletMap.tsx - badge no JS do marker
// ============================================================
{
  const FILE = path.resolve('src/components/map/LeafletMap.tsx');
  let content = fs.readFileSync(FILE, 'utf8');
  const original = content;
  fs.writeFileSync(FILE + '.bak-badgejs-' + Date.now(), original, 'utf8');

  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const cr = eol === '\r\n' ? '\r' : '';

  // Checagem CORRETA: procurar pela logica JS (Number(m.rating)), nao pelo CSS
  if (content.includes('Number(m.rating).toFixed')) {
    console.log('LeafletMap: logica do badge ja presente.');
  } else {
    const lines = content.split('\n');
    let iconIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes('var icon = L.divIcon({')) { iconIdx = i; break; }
    }
    if (iconIdx === -1) {
      console.error('LeafletMap: ERRO var icon = L.divIcon({ nao encontrado');
    } else {
      const indent = lines[iconIdx].match(/^(\s*)/)[0];
      const badgeLines = [
        indent + "var badge = (m.rating && m.rating > 0) ? '<div class=\"business-rating-badge\">' + Number(m.rating).toFixed(1) + '</div>' : '';" + cr,
        indent + "html = '<div class=\"business-marker-wrapper\">' + html + badge + '</div>';" + cr,
      ];
      lines.splice(iconIdx, 0, ...badgeLines);
      content = lines.join('\n');
      fs.writeFileSync(FILE, content, 'utf8');
      console.log('LeafletMap: + logica do badge inserida no JS antes de var icon.');
    }
  }
}

// ============================================================
// 2) HomeScreen.tsx - estrela no card
// ============================================================
{
  const FILE = path.resolve('src/screens/HomeScreen.tsx');
  let content = fs.readFileSync(FILE, 'utf8');
  const original = content;
  fs.writeFileSync(FILE + '.bak-cardrating-' + Date.now(), original, 'utf8');

  const eol = content.includes('\r\n') ? '\r\n' : '\n';

  if (content.includes('Number(item.rating).toFixed')) {
    console.log('HomeScreen: rating no card ja presente.');
  } else {
    // Ancora: a linha do subtitle do card
    const anchor = `<Text style={styles.infoCardSubtitle} numberOfLines={1}>{getCategoryById(item.category)?.name || item.category || 'Servicos'}</Text>`;
    const ratingJsx = anchor + eol +
      `      {item.rating ? (` + eol +
      `        <Text style={{ fontSize: 12, color: colors.primary, fontWeight: 'bold', marginTop: 2 }}>{'\\u2605 ' + Number(item.rating).toFixed(1)}</Text>` + eol +
      `      ) : null}`;

    if (content.includes(anchor)) {
      content = content.replace(anchor, ratingJsx);
      fs.writeFileSync(FILE, content, 'utf8');
      console.log('HomeScreen: + estrela/nota no card apos o subtitle.');
    } else {
      console.warn('HomeScreen: AVISO anchor do subtitle nao bateu. Cole as linhas 333-335.');
    }
  }
}

console.log('\nPRONTO. Rode npx tsc --noEmit para validar.');
