import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  FacebookAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

export const isNativeMobile = Capacitor.isNativePlatform();
export const isFirebaseConfigured = isNativeMobile || Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
export const isFacebookAuthEnabled = import.meta.env.VITE_ENABLE_FACEBOOK_AUTH === 'true';

function getFirebaseAuthInstance() {
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
    throw new Error('Firebase Auth Web non configuré dans apps/web-app/.env.');
  }
  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  return getAuth(app);
}

/**
 * Connexion Google native Android & Web :
 * - Sur Android : tente Credential Manager puis bascule AUTOMATIQUEMENT sur
 *   { useCredentialManager: false } si l'appareil renvoie "doesn't support credential manager".
 */
export async function signInWithGoogleToken(): Promise<{ idToken: string; email: string; displayName: string }> {
  if (isNativeMobile) {
    let result;
    try {
      result = await FirebaseAuthentication.signInWithGoogle();
    } catch (firstErr) {
      const msg = firstErr instanceof Error ? firstErr.message.toLowerCase() : String(firstErr).toLowerCase();
      if (msg.includes('credential') || msg.includes('support') || msg.includes('provider') || msg.includes('no credentials')) {
        // Fallback officiel Capawesome pour Android sans Credential Manager
        result = await FirebaseAuthentication.signInWithGoogle({
          useCredentialManager: false,
        } as Record<string, unknown>);
      } else {
        throw firstErr;
      }
    }

    const { token } = await FirebaseAuthentication.getIdToken({ forceRefresh: true });
    if (!token) {
      throw new Error('Impossible de récupérer le jeton Google natif. Vérifiez google-services.json et le SHA-1.');
    }
    return {
      idToken: token,
      email: result.user?.email || '',
      displayName: result.user?.displayName || result.user?.email || 'Utilisateur',
    };
  }

  const auth = getFirebaseAuthInstance();
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  const idToken = await result.user.getIdToken();
  return {
    idToken,
    email: result.user.email || '',
    displayName: result.user.displayName || result.user.email || 'Utilisateur',
  };
}

export async function signInWithFacebookToken(): Promise<{ idToken: string; email: string; displayName: string }> {
  if (!isFacebookAuthEnabled) {
    throw new Error('Connexion Facebook en attente de récupération du portefeuille Meta.');
  }
  if (isNativeMobile) {
    const result = await FirebaseAuthentication.signInWithFacebook();
    const { token } = await FirebaseAuthentication.getIdToken();
    if (!token) throw new Error('Jeton Facebook natif introuvable.');
    return {
      idToken: token,
      email: result.user?.email || '',
      displayName: result.user?.displayName || result.user?.email || 'Utilisateur',
    };
  }
  const auth = getFirebaseAuthInstance();
  const provider = new FacebookAuthProvider();
  provider.addScope('email');
  const result = await signInWithPopup(auth, provider);
  const idToken = await result.user.getIdToken();
  return {
    idToken,
    email: result.user.email || '',
    displayName: result.user.displayName || result.user.email || 'Utilisateur',
  };
}

export async function signOutFirebase(): Promise<void> {
  if (isNativeMobile) {
    await FirebaseAuthentication.signOut().catch(() => {});
    return;
  }
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId) return;
  await signOut(getFirebaseAuthInstance()).catch(() => {});
}
