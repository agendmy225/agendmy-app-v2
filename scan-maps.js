const fs = require('fs');
const path = require('path');

// 1. Verificar se react-native-webview esta instalado
console.log('=== 1. Dependencias instaladas ===');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const deps = { ...pkg.dependencies, ...pkg.devDependencies };
console.log('react-native-webview:', deps['react-native-webview'] || 'NAO INSTALADO');
console.log('react-native-maps:', deps['react-native-maps'] || 'NAO INSTALADO');
console.log('@react-native-community/geolocation:', deps['@react-native-community/geolocation'] || deps['react-native-geolocation-service'] || 'NAO INSTALADO');

// 2. Encontrar todos os arquivos com MapView
console.log('\n=== 2. Arquivos com MapView ===');
function findFiles(dir, results = []) {
  const items = fs.readdirSync(dir);
  for (const item of items) {
    const full = path.join(dir, item);
    if (fs.statSync(full).isDirectory()) {
      if (!item.startsWith('.') && item !== 'node_modules') findFiles(full, results);
    } else if (item.endsWith('.tsx') || item.endsWith('.ts')) {
      results.push(full);
    }
  }
  return results;
}

const files = findFiles('src');
const mapFiles = [];
files.forEach(f => {
  const c = fs.readFileSync(f, 'utf8');
  if (c.includes('<MapView') || c.includes('react-native-maps')) {
    const mapViewCount = (c.match(/<MapView/g) || []).length;
    const markerCount = (c.match(/<Marker/g) || []).length;
    mapFiles.push({ file: f.replace(/\\/g, '/'), mapViews: mapViewCount, markers: markerCount });
  }
});

mapFiles.forEach(m => {
  console.log(`  ${m.file} -> ${m.mapViews} MapView(s), ${m.markers} Marker(s)`);
});

// 3. Ver structure do business para markers
console.log('\n=== 3. Como business.location esta estruturado ===');
const businessesService = fs.readFileSync('src/services/businesses.ts', 'utf8');
const locIdx = businessesService.indexOf('location?:');
if (locIdx > -1) {
  console.log(businessesService.substring(locIdx, locIdx + 200));
}

// 4. Ver se tem hook de geolocalizacao
console.log('\n=== 4. Hooks de geolocalizacao ===');
const hookFiles = files.filter(f => f.toLowerCase().includes('location') || f.toLowerCase().includes('geo'));
hookFiles.forEach(f => console.log('  ' + f.replace(/\\/g, '/')));
