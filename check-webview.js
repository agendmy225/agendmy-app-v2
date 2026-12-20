const fs = require('fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const deps = { ...pkg.dependencies };
console.log('react-native-webview:', deps['react-native-webview'] || 'NAO INSTALADO');

// Verificar se LeafletMap.tsx ja esta no lugar certo
const targetPath = 'src/components/map/LeafletMap.tsx';
console.log('\nLeafletMap.tsx em', targetPath, ':', fs.existsSync(targetPath) ? 'OK' : 'FALTA - precisa copiar');
