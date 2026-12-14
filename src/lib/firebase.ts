import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

// In-memory JWT token for email/password & sandbox sessions (never stored in localStorage/sessionStorage)
let inMemoryToken: string | null = null;

export function setMemoryToken(token: string | null) {
  inMemoryToken = token;
}

export function getMemoryToken(): string | null {
  return inMemoryToken;
}

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const logOut = async () => {
  setMemoryToken(null);
  await signOut(auth);
};

export async function getActiveBearerToken(): Promise<string | null> {
  if (inMemoryToken) {
    return inMemoryToken;
  }
  await auth.authStateReady();
  const user = auth.currentUser;
  if (user) {
    return user.getIdToken();
  }
  return null;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = await getActiveBearerToken();
  if (!token) {
    throw new Error('Authentication required. Please sign in.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
