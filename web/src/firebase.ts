// Conexao com o mesmo Firebase do aplicativo (mesmo banco, login e funcoes).
// Os valores podem ser trocados pelo arquivo web/.env.local (VITE_FIREBASE_*),
// gerado pelo instalador quando o app Web estiver registrado no Firebase.
import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, indexedDBLocalPersistence, initializeAuth } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

const env = import.meta.env;

const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyBjhaZTVdk_qg3rq9ntEvLDr6U-uzjtMYA',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'agendmy-b7ed5.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'agendmy-b7ed5',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'agendmy-b7ed5.firebasestorage.app',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '159351586702',
  appId: env.VITE_FIREBASE_APP_ID || '1:159351586702:android:b8cffbb558c8bc0fafaedf',
};

export const app = initializeApp(firebaseConfig);
// Login sem o modulo de popup do Google (nao usamos): abre mais rapido.
export const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });

// Dados guardados no celular: ao abrir de novo, mostra na hora e atualiza depois.
const makeDb = () => {
  try {
    return initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  } catch {
    return initializeFirestore(app, {});
  }
};
export const db = makeDb();
export const storage = getStorage(app);

/** Funcoes do servidor: carregadas so quando precisa (agendar, horarios livres). */
export const getFunctionsSP = async () => {
  const { getFunctions } = await import('firebase/functions');
  return getFunctions(app, 'southamerica-east1');
};
