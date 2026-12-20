// patch-review-screen-photo.js
// Adiciona foto circular do profissional na ReviewScreen.
//
// O que faz:
//   1) Importa Image, useEffect, getProfessionalById, useResolvedFirebaseUrl
//   2) Adiciona state professional + useEffect que busca pelo professionalId
//   3) Renderiza foto circular grande (72px) acima das estrelas do profissional,
//      com fallback (inicial em vermelho) se nao houver imagem
//   4) Estiliza .professionalAvatarContainer, .professionalAvatar, .professionalAvatarFallback
//
// Uso: node patch-review-screen-photo.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/reviews/ReviewScreen.tsx');

if (!fs.existsSync(FILE)) {
  console.error('ERRO: ReviewScreen.tsx nao encontrado em', FILE);
  process.exit(1);
}

let content = fs.readFileSync(FILE, 'utf8');
const original = content;

// Backup
fs.writeFileSync(FILE + '.bak-photo-' + Date.now(), original, 'utf8');

const changes = [];

// ============================================================
// 1) IMPORTS
// ============================================================

// 1a) Importar useEffect (atualmente so importa useState)
if (!content.includes('useState, useEffect')) {
  content = content.replace(
    "import React, { useState } from 'react';",
    "import React, { useState, useEffect } from 'react';"
  );
  changes.push('+ useEffect no import do react');
}

// 1b) Importar Image do react-native
if (!/^\s*Image,?\s*$/m.test(content)) {
  content = content.replace(
    "  Alert,\n  SafeAreaView,",
    "  Alert,\n  Image,\n  SafeAreaView,"
  );
  changes.push('+ Image no import do react-native');
}

// 1c) Importar getProfessionalById
if (!content.includes('getProfessionalById')) {
  content = content.replace(
    "import { addReview } from '../../services/reviews';",
    "import { addReview } from '../../services/reviews';\nimport { getProfessionalById, Professional } from '../../services/professionals';"
  );
  changes.push('+ import getProfessionalById, Professional');
}

// 1d) Importar useResolvedFirebaseUrl
if (!content.includes("from '../../hooks/useResolvedFirebaseUrl'")) {
  content = content.replace(
    "import { firestore, collection, query, where, getDocs } from '../../config/firebase';",
    "import { firestore, collection, query, where, getDocs } from '../../config/firebase';\nimport { useResolvedFirebaseUrl } from '../../hooks/useResolvedFirebaseUrl';"
  );
  changes.push('+ import useResolvedFirebaseUrl');
}

// ============================================================
// 2) STATE + USEEFFECT (busca profissional)
// ============================================================
if (!content.includes('const [professional, setProfessional]')) {
  const anchor = "const [professionalRating, setProfessionalRating] = useState(0);";
  const replacement = anchor +
    `\n  const [professional, setProfessional] = useState<Professional | null>(null);` +
    `\n  const professionalImageUrl = useResolvedFirebaseUrl(professional?.image);` +
    `\n  useEffect(() => {` +
    `\n    let mounted = true;` +
    `\n    if (route.params && (route.params as ReviewScreenParams).professionalId) {` +
    `\n      const pid = (route.params as ReviewScreenParams).professionalId!;` +
    `\n      getProfessionalById(pid)` +
    `\n        .then((p) => { if (mounted) setProfessional(p); })` +
    `\n        .catch((err) => console.warn('[ReviewScreen] erro ao buscar profissional:', err?.message));` +
    `\n    }` +
    `\n    return () => { mounted = false; };` +
    `\n  }, [route.params]);`;
  content = content.replace(anchor, replacement);
  changes.push('+ state professional + useEffect que busca pelo professionalId');
}

// ============================================================
// 3) JSX - foto circular acima das estrelas do profissional
// ============================================================
if (!content.includes('professionalAvatarContainer')) {
  const oldBlock = `{/* Avaliacao do profissional */}
        {professionalId && professionalName ? (
          <View style={styles.ratingSection}>
            <Text style={styles.sectionTitle}>Como foi o atendimento de {professionalName}?</Text>`;

  const newBlock = `{/* Avaliacao do profissional */}
        {professionalId && professionalName ? (
          <View style={styles.ratingSection}>
            <View style={styles.professionalAvatarContainer}>
              {professionalImageUrl ? (
                <Image
                  source={{ uri: professionalImageUrl }}
                  style={styles.professionalAvatar}
                />
              ) : (
                <View style={styles.professionalAvatarFallback}>
                  <Text style={styles.professionalAvatarFallbackText}>
                    {(professionalName || '?').charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
            </View>
            <Text style={styles.sectionTitle}>Como foi o atendimento de {professionalName}?</Text>`;

  if (content.includes(oldBlock)) {
    content = content.replace(oldBlock, newBlock);
    changes.push('+ JSX da foto circular acima das estrelas do profissional');
  } else {
    console.warn('AVISO: bloco de "Avaliacao do profissional" nao encontrado para inserir foto');
  }
}

// ============================================================
// 4) STYLES
// ============================================================
if (!content.includes('professionalAvatarContainer:')) {
  const styleAnchor = `  starsContainer: {`;
  const styleAdd = `  professionalAvatarContainer: {
    marginBottom: 12,
    alignItems: 'center',
  },
  professionalAvatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 3,
    borderColor: colors.primary,
  },
  professionalAvatarFallback: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: colors.primary,
  },
  professionalAvatarFallbackText: {
    color: colors.white,
    fontSize: 28,
    fontWeight: 'bold',
  },
`;
  if (content.includes(styleAnchor)) {
    content = content.replace(styleAnchor, styleAdd + styleAnchor);
    changes.push('+ styles do avatar (container, image, fallback, fallbackText)');
  } else {
    console.warn('AVISO: nao achei anchor "starsContainer" para inserir styles');
  }
}

// ============================================================
// SALVAR
// ============================================================
if (content === original) {
  console.log('NENHUMA mudanca aplicada.');
  process.exit(1);
}

fs.writeFileSync(FILE, content, 'utf8');

console.log('=== MUDANCAS em ReviewScreen.tsx ===');
changes.forEach(c => console.log('  ' + c));
console.log('\nArquivo salvo em UTF-8.');
