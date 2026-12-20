// patch-address-struct-B.js
// FASE 2 - Etapa B (UI): adiciona os campos de endereco estruturado.
//   1) Funcao buscarCep (consulta ViaCEP e preenche rua/bairro/cidade/UF)
//   2) Campo CEP (antes da Rua) - busca automatica ao completar 8 digitos
//   3) Campos Bairro, Cidade, Estado (depois do Complemento)
//
// Uso: node patch-address-struct-B.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/business/BusinessSettingsScreen.tsx');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;
fs.writeFileSync(FILE + '.bak-structB-' + Date.now(), original, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';
const J = (arr) => arr.join(eol);
let changes = [];

// ---------------------------------------------
// 1) Funcao buscarCep antes de "const renderGeneralSettings = () => ("
// ---------------------------------------------
{
  const anchor = `  const renderGeneralSettings = () => (`;
  const func = J([
    '  // Busca endereco pelo CEP via ViaCEP e preenche os campos automaticamente',
    '  const buscarCep = async (cepValue: string) => {',
    "    const cleaned = (cepValue || '').replace(/\\D/g, '');",
    '    if (cleaned.length !== 8) { return; }',
    '    try {',
    '      const result = await getAddressFromCep(cleaned);',
    '      if (result) {',
    '        setSettings((prev) => ({',
    '          ...prev,',
    '          address: result.street || prev.address,',
    '          neighborhood: result.neighborhood || prev.neighborhood,',
    '          city: result.city || prev.city,',
    '          state: result.state || prev.state,',
    '        }));',
    '      } else {',
    "        Alert.alert('CEP nao encontrado', 'Verifique o CEP ou preencha o endereco manualmente.');",
    '      }',
    '    } catch (e) {',
    "      console.warn('[buscarCep] erro:', e);",
    '    }',
    '  };',
    '',
    '  const renderGeneralSettings = () => (',
  ]);
  if (content.includes('const buscarCep = async')) {
    console.log('  (buscarCep ja presente)');
  } else if (content.includes(anchor)) {
    content = content.replace(anchor, func);
    changes.push('funcao buscarCep (ViaCEP)');
  } else {
    console.warn('  AVISO: anchor de renderGeneralSettings nao bateu');
  }
}

// ---------------------------------------------
// 2) Campo CEP antes da "Rua/Avenida"
// ---------------------------------------------
{
  const anchor = J([
    '      <View style={styles.inputContainer}>',
    '        <Text style={styles.inputLabel}>Rua/Avenida</Text>',
  ]);
  const cepField = J([
    '      <View style={styles.inputContainer}>',
    '        <Text style={styles.inputLabel}>CEP</Text>',
    '        <TextInput',
    '          style={styles.input}',
    "          value={settings.zipCode || ''}",
    '          onChangeText={(value) => {',
    '            const formatted = formatCep(value);',
    "            updateSettings('zipCode', formatted);",
    "            const cleaned = value.replace(/\\D/g, '');",
    '            if (cleaned.length === 8) { buscarCep(cleaned); }',
    '          }}',
    '          placeholder="00000-000"',
    '          keyboardType="numeric"',
    '          maxLength={9}',
    '        />',
    '      </View>',
    '',
    '      <View style={styles.inputContainer}>',
    '        <Text style={styles.inputLabel}>Rua/Avenida</Text>',
  ]);
  if (content.includes('Text style={styles.inputLabel}>CEP</Text>')) {
    console.log('  (campo CEP ja presente)');
  } else if (content.includes(anchor)) {
    content = content.replace(anchor, cepField);
    changes.push('campo CEP (antes da Rua) com busca automatica');
  } else {
    console.warn('  AVISO: anchor da Rua/Avenida nao bateu');
  }
}

// ---------------------------------------------
// 3) Campos Bairro, Cidade, Estado depois do Complemento
// ---------------------------------------------
{
  const anchor = J([
    "          value={settings.addressComplement || ''}",
    "          onChangeText={(value) => updateSettings('addressComplement', value)}",
    '          placeholder="Apto, sala, andar, etc."',
    '        />',
    '      </View>',
  ]);
  const extraFields = anchor + eol + J([
    '',
    '      <View style={styles.inputContainer}>',
    '        <Text style={styles.inputLabel}>Bairro</Text>',
    '        <TextInput',
    '          style={styles.input}',
    "          value={settings.neighborhood || ''}",
    "          onChangeText={(value) => updateSettings('neighborhood', value)}",
    '          placeholder="Bairro"',
    '        />',
    '      </View>',
    '',
    '      <View style={styles.inputContainer}>',
    '        <Text style={styles.inputLabel}>Cidade</Text>',
    '        <TextInput',
    '          style={styles.input}',
    "          value={settings.city || ''}",
    "          onChangeText={(value) => updateSettings('city', value)}",
    '          placeholder="Cidade"',
    '        />',
    '      </View>',
    '',
    '      <View style={styles.inputContainer}>',
    '        <Text style={styles.inputLabel}>Estado (UF)</Text>',
    '        <TextInput',
    '          style={styles.input}',
    "          value={settings.state || ''}",
    "          onChangeText={(value) => updateSettings('state', value.toUpperCase())}",
    '          placeholder="SP"',
    '          maxLength={2}',
    '          autoCapitalize="characters"',
    '        />',
    '      </View>',
  ]);
  if (content.includes('Text style={styles.inputLabel}>Bairro</Text>')) {
    console.log('  (campos bairro/cidade/estado ja presentes)');
  } else if (content.includes(anchor)) {
    content = content.replace(anchor, extraFields);
    changes.push('campos Bairro, Cidade, Estado (depois do Complemento)');
  } else {
    console.warn('  AVISO: anchor do Complemento nao bateu');
  }
}

// SALVAR
if (content === original) {
  console.log('\nNenhuma mudanca aplicada.');
  process.exit(1);
}
fs.writeFileSync(FILE, content, 'utf8');
console.log('\n=== MUDANCAS (Patch B) ===');
changes.forEach(c => console.log('  + ' + c));
console.log('\nSalvo. Rode npx tsc --noEmit para validar.');
