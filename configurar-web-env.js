// configurar-web-env.js
// Grava a configuracao do app Web "agendmy-web" (Firebase) e a chave das
// notificacoes em web/.env e gera o site de novo (npm run build).
// Uso: na pasta C:\agendmy\agendmy-app-v2 ->  node configurar-web-env.js
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = process.cwd();
const WEB = path.join(ROOT, 'web');
if (!fs.existsSync(path.join(WEB, 'package.json'))) {
  console.error('ERRO: rode na pasta C:\\agendmy\\agendmy-app-v2 (a pasta web nao foi encontrada).');
  process.exit(1);
}

const env = [
  'VITE_FIREBASE_API_KEY=AIzaSyDIvleMTgmAn9mqiwXcwcCfAvDnX3CZMWQ',
  'VITE_FIREBASE_AUTH_DOMAIN=agendmy-b7ed5.firebaseapp.com',
  'VITE_FIREBASE_PROJECT_ID=agendmy-b7ed5',
  'VITE_FIREBASE_STORAGE_BUCKET=agendmy-b7ed5.firebasestorage.app',
  'VITE_FIREBASE_MESSAGING_SENDER_ID=159351586702',
  'VITE_FIREBASE_APP_ID=1:159351586702:web:8928093ea08235e8afaedf',
  'VITE_FIREBASE_VAPID_KEY=BJwfsI0e3fFkYpeZUb1n3hSPP8Evd3MsaljWu_s8PTWFhrGUK3_1sldNMNZx2rqphcBZcYFItyIvRpEKPz0k5vU',
  '',
].join('\n');
fs.writeFileSync(path.join(WEB, '.env'), env);
console.log('OK  web/.env gravado (app Web agendmyweb + chave das notificacoes)');

console.log('...  gerando o site (npm run build)');
try {
  execSync('npm run build', { cwd: WEB, stdio: 'inherit' });
} catch (e) {
  console.log('ERRO no build. Copie a mensagem acima e me envie.');
  process.exit(1);
}
const built = fs.readdirSync(path.join(WEB, 'dist', 'assets')).filter((f) => f.endsWith('.js'))
  .some((f) => fs.readFileSync(path.join(WEB, 'dist', 'assets', f), 'utf8').includes('8928093ea08235e8afaedf'));
console.log(built ? 'OK  site gerado com a configuracao Web' : 'AVISO: a configuracao nao entrou no site, me avise');
console.log('');
console.log('PRONTO! Agora publique:');
console.log('   $fb = "$(npm prefix -g)\\firebase.cmd"');
console.log('   & $fb deploy --only hosting');
