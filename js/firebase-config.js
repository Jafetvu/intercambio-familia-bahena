/**
 * Configuración de Firebase (valores de ejemplo).
 *
 * Reemplaza los valores con los de tu proyecto en Firebase Console:
 * Configuración del proyecto -> Tus apps -> App web.
 *
 * IMPORTANTE:
 * - ADMIN_UID debe coincidir exactamente con el UID de "Jafet" en Firebase Authentication
 *   y con la función adminUid() dentro de firestore.rules.
 * - La seguridad real siempre se valida en firestore.rules usando el UID.
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyArwmeVObbMmILXH4g__Tm1o0iHnKVkxpw',
  authDomain: 'intercambio-jafet.firebaseapp.com',
  projectId: 'intercambio-jafet',
  storageBucket: 'intercambio-jafet.firebasestorage.app',
  messagingSenderId: '195581492216',
  appId: '1:195581492216:web:d30337ee3b38046625f40d'
};

export const ADMIN_UID = 'aVY3zI8wdWWPrJmiHfjtyoLqcX23';
export const ADMIN_AUTH_EMAIL = 'jafet@intercambio-navideno.app';
export const ADMIN_RESERVED_SLUG = 'jafet';
export const ADMIN_DISPLAY_NAME = 'Jafet';
export const AUTH_EMAIL_DOMAIN = 'intercambio-navideno.app';
export const MAX_WISHES = 5;
export const WISH_SLOTS = ['1', '2', '3', '4', '5'];
export const MIN_PARTICIPANTS_FOR_DRAW = 3;

export function isFirebaseConfigured() {
  const values = [
    firebaseConfig.apiKey,
    firebaseConfig.authDomain,
    firebaseConfig.projectId,
    firebaseConfig.appId
  ];
  return values.every(
    (v) =>
      typeof v === 'string' &&
      v.trim().length > 0 &&
      !v.startsWith('TU_') &&
      !v.includes('tu-proyecto-navideno')
  );
}
