import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User
} from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  setDoc,
  getDoc,
  type Firestore
} from 'firebase/firestore';
import type { FarmData } from '../types';

export interface FirebaseConfigObj {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

let appInstance: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;

export function getFirestoreDb(): Firestore | null {
  return dbInstance;
}

export function getEnvFirebaseConfig(): FirebaseConfigObj | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;
  const appId = import.meta.env.VITE_FIREBASE_APP_ID;
  if (apiKey && projectId && authDomain && appId) {
    return { apiKey, authDomain, projectId, appId };
  }
  return null;
}

export function parseFirebaseConfig(jsonStr?: string): FirebaseConfigObj | null {
  if (jsonStr && jsonStr.trim()) {
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed.apiKey && parsed.projectId) return parsed;
    } catch {
      return null;
    }
  }
  return getEnvFirebaseConfig();
}

export function initFirebaseIfConfigured(configJson?: string): { ready: boolean; projectId?: string } {
  const cfg = parseFirebaseConfig(configJson);
  if (!cfg) return { ready: false };

  try {
    if (!getApps().length) {
      appInstance = initializeApp(cfg);
      dbInstance = initializeFirestore(appInstance, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
      });
    } else if (!appInstance) {
      appInstance = getApps()[0];
      dbInstance = getFirestore(appInstance);
    }
    return { ready: true, projectId: cfg.projectId };
  } catch (err) {
    console.warn('Firebase init fallback:', err);
    return { ready: false };
  }
}

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  if (!appInstance) return () => {};
  const auth = getAuth(appInstance);
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGoogle(): Promise<User | null> {
  if (!appInstance) {
    throw new Error('Firebase is not connected yet. Connect Firebase in Settings or try Live Demo.');
  }
  const auth = getAuth(appInstance);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const res = await signInWithPopup(auth, provider);
  return res.user;
}

export async function signOutGoogle(): Promise<void> {
  if (!appInstance) return;
  await signOut(getAuth(appInstance));
}

export async function pushFarmToCloud(userId: string, data: FarmData): Promise<void> {
  if (!dbInstance) return;
  // Strip private local-only API keys before cloud sync if desired, or keep encrypted under user's own uid
  const ref = doc(dbInstance, 'users', userId, 'farms', 'ms-farms-main');
  await setDoc(ref, { ...data, lastUpdatedAt: new Date().toISOString() }, { merge: true });
}

export async function pullFarmFromCloud(userId: string): Promise<FarmData | null> {
  if (!dbInstance) return null;
  const ref = doc(dbInstance, 'users', userId, 'farms', 'ms-farms-main');
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  return snap.data() as FarmData;
}
