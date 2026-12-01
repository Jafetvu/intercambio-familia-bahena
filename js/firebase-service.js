import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  deleteUser
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  initializeFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  onSnapshot,
  writeBatch,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

import {
  firebaseConfig,
  isFirebaseConfigured,
  ADMIN_UID,
  ADMIN_AUTH_EMAIL,
  ADMIN_DISPLAY_NAME,
  ADMIN_RESERVED_SLUG,
  AUTH_EMAIL_DOMAIN,
  MAX_WISHES,
  WISH_SLOTS,
  MIN_PARTICIPANTS_FOR_DRAW
} from './firebase-config.js';
import {
  validateParticipantName,
  validatePin,
  validateHttpUrl,
  isSafeImageDataUrl,
  generateSecureId,
  mapFirebaseError
} from './utils.js';
import { generateDrawAssignments } from './draw-engine.js';

let app = null;
let auth = null;
let db = null;

/**
 * Inicializa Firebase solo si la configuración ya fue completada.
 */
export function initFirebase() {
  if (!isFirebaseConfigured()) {
    return { ready: false };
  }
  if (!app) {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true
    });
  }
  return { ready: true, app, auth, db };
}

function requireReady() {
  if (!auth || !db) {
    throw new Error(
      'Firebase aún no está configurado. Actualiza js/firebase-config.js siguiendo el README.'
    );
  }
}

export function isAdminUser(uid) {
  return Boolean(uid && uid === ADMIN_UID);
}

/**
 * Suscripción a cambios de sesión de Firebase Auth.
 */
export function subscribeAuthState(callback) {
  requireReady();
  return onAuthStateChanged(auth, callback);
}

/**
 * Lee el estado actual del sorteo (meta/draw).
 */
export async function getDrawStateOnce() {
  requireReady();
  const snap = await getDoc(doc(db, 'meta', 'draw'));
  if (!snap.exists()) {
    return { status: 'open', drawId: '', participantCount: 0, drawnAt: null };
  }
  const data = snap.data();
  return {
    status: data.status === 'drawn' ? 'drawn' : 'open',
    drawId: data.drawId || '',
    participantCount: Number(data.participantCount || 0),
    drawnAt: data.drawnAt || null
  };
}

/**
 * Suscripción en tiempo real al estado del sorteo.
 */
export function subscribeDrawState(onUpdate, onError) {
  requireReady();
  return onSnapshot(
    doc(db, 'meta', 'draw'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate({ status: 'open', drawId: '', participantCount: 0, drawnAt: null });
        return;
      }
      const data = snap.data();
      onUpdate({
        status: data.status === 'drawn' ? 'drawn' : 'open',
        drawId: data.drawId || '',
        participantCount: Number(data.participantCount || 0),
        drawnAt: data.drawnAt || null
      });
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

/**
 * Registra un nuevo participante:
 * 1. Valida nombre (bloquea "Jafet" y normaliza para correo ficticio) y PIN >= 6 dígitos.
 * 2. Verifica que el sorteo siga abierto.
 * 3. Crea cuenta en Firebase Auth y escribe atómicamente participants/{uid} + nameIndex/{slug}.
 * 4. Si Firestore rechaza la escritura (nombre duplicado o sorteo recién cerrado), elimina la cuenta Auth recién creada.
 */
export async function registerParticipant(rawName, rawPin) {
  requireReady();

  const nameCheck = validateParticipantName(rawName, { isRegistration: true });
  if (!nameCheck.valid) {
    throw new Error(nameCheck.error);
  }

  const pinCheck = validatePin(rawPin);
  if (!pinCheck.valid) {
    throw new Error(pinCheck.error);
  }

  const drawState = await getDrawStateOnce();
  if (drawState.status === 'drawn') {
    throw new Error('Las inscripciones están cerradas porque el sorteo ya se realizó.');
  }

  let createdUser = null;
  try {
    const credential = await createUserWithEmailAndPassword(
      auth,
      nameCheck.email,
      pinCheck.pin
    );
    createdUser = credential.user;

    const now = serverTimestamp();
    const batch = writeBatch(db);

    batch.set(doc(db, 'nameIndex', nameCheck.slug), {
      uid: createdUser.uid,
      createdAt: now
    });

    batch.set(doc(db, 'participants', createdUser.uid), {
      name: nameCheck.displayName,
      normalizedName: nameCheck.normalizedName,
      slug: nameCheck.slug,
      wishCount: 0,
      isAdmin: false,
      createdAt: now,
      updatedAt: now
    });

    await batch.commit();
    return createdUser;
  } catch (error) {
    if (createdUser) {
      try {
        await deleteUser(createdUser);
      } catch {
        await signOut(auth).catch(() => {});
      }
    }
    throw new Error(mapFirebaseError(error));
  }
}

/**
 * Inicia sesión con nombre normalizado (correo ficticio) y PIN.
 */
export async function loginParticipant(rawName, rawPin) {
  requireReady();

  const nameCheck = validateParticipantName(rawName, { isRegistration: false });
  if (!nameCheck.valid) {
    throw new Error(nameCheck.error);
  }

  const isAdminLogin = nameCheck.email.toLowerCase() === ADMIN_AUTH_EMAIL.toLowerCase();
  let secret = '';

  if (isAdminLogin) {
    secret = typeof rawPin === 'string' ? rawPin.trim() : '';
    if (secret.length < 6) {
      throw new Error('Ingresa tu PIN o contraseña de administrador (mínimo 6 caracteres).');
    }
  } else {
    const pinCheck = validatePin(rawPin);
    if (!pinCheck.valid) {
      throw new Error(pinCheck.error);
    }
    secret = pinCheck.pin;
  }

  try {
    const credential = await signInWithEmailAndPassword(auth, nameCheck.email, secret);
    return credential.user;
  } catch (error) {
    throw new Error(mapFirebaseError(error));
  }
}

/**
 * Cierra la sesión actual.
 */
export async function logoutParticipant() {
  requireReady();
  await signOut(auth);
}

/**
 * Garantiza que Jafet (creado manualmente en Firebase Console) también participe
 * automáticamente en la lista de participantes al iniciar sesión por primera vez.
 */
export async function ensureAdminParticipantProfile(user) {
  requireReady();
  if (!user || !isAdminUser(user.uid)) {
    return null;
  }

  const participantRef = doc(db, 'participants', user.uid);
  const existing = await getDoc(participantRef);
  if (existing.exists()) {
    return { uid: existing.id, ...existing.data() };
  }

  const drawState = await getDrawStateOnce();
  if (drawState.status === 'drawn') {
    return null;
  }

  const nameIndexRef = doc(db, 'nameIndex', ADMIN_RESERVED_SLUG);
  const nameIndexSnap = await getDoc(nameIndexRef);

  const now = serverTimestamp();
  const batch = writeBatch(db);

  if (!nameIndexSnap.exists()) {
    batch.set(nameIndexRef, {
      uid: user.uid,
      createdAt: now
    });
  }

  batch.set(participantRef, {
    name: ADMIN_DISPLAY_NAME,
    normalizedName: ADMIN_RESERVED_SLUG,
    slug: ADMIN_RESERVED_SLUG,
    wishCount: 0,
    isAdmin: true,
    createdAt: now,
    updatedAt: now
  });

  await batch.commit();

  return {
    uid: user.uid,
    name: ADMIN_DISPLAY_NAME,
    normalizedName: ADMIN_RESERVED_SLUG,
    slug: ADMIN_RESERVED_SLUG,
    wishCount: 0,
    isAdmin: true
  };
}

/**
 * Permite a un participante previamente eliminado por el admin volver a inscribirse
 * con su cuenta existente mientras el sorteo siga abierto.
 */
export async function reEnrollParticipant(user, rawDisplayName) {
  requireReady();
  if (!user || !user.email) {
    throw new Error('Sesión no válida.');
  }

  const drawState = await getDrawStateOnce();
  if (drawState.status === 'drawn') {
    throw new Error('El sorteo ya se realizó; no es posible volver a inscribirse.');
  }

  const expectedSlug = user.email.endsWith(`@${AUTH_EMAIL_DOMAIN}`)
    ? user.email.slice(0, -(AUTH_EMAIL_DOMAIN.length + 1))
    : '';

  const nameCheck = validateParticipantName(rawDisplayName, {
    isRegistration: !isAdminUser(user.uid)
  });
  if (!nameCheck.valid) {
    throw new Error(nameCheck.error);
  }

  if (expectedSlug && nameCheck.slug !== expectedSlug) {
    throw new Error(
      'Usa el mismo nombre con el que creaste tu cuenta (se permiten cambios de mayúsculas o acentos).'
    );
  }

  const nameIndexRef = doc(db, 'nameIndex', nameCheck.slug);
  const nameIndexSnap = await getDoc(nameIndexRef);
  if (nameIndexSnap.exists() && nameIndexSnap.data().uid !== user.uid) {
    throw new Error('Ese nombre ya está siendo usado por otro participante.');
  }

  const now = serverTimestamp();
  const batch = writeBatch(db);

  if (!nameIndexSnap.exists()) {
    batch.set(nameIndexRef, {
      uid: user.uid,
      createdAt: now
    });
  }

  batch.set(doc(db, 'participants', user.uid), {
    name: nameCheck.displayName,
    normalizedName: nameCheck.normalizedName,
    slug: nameCheck.slug,
    wishCount: 0,
    isAdmin: isAdminUser(user.uid),
    createdAt: now,
    updatedAt: now
  });

  await batch.commit();
}

/**
 * Suscripción en tiempo real a todos los participantes inscritos.
 */
export function subscribeParticipants(onUpdate, onError) {
  requireReady();
  return onSnapshot(
    collection(db, 'participants'),
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => ({ uid: d.id, ...d.data() }))
        .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' }));
      onUpdate(list);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

/**
 * Suscripción en tiempo real a la lista de deseos de un usuario
 * (permitido solo para el dueño o quien tiene asignado regalarle).
 */
export function subscribeWishes(ownerUid, onUpdate, onError) {
  requireReady();
  return onSnapshot(
    collection(db, 'participants', ownerUid, 'wishes'),
    (snapshot) => {
      const wishes = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => Number(a.slot || a.id) - Number(b.slot || b.id));
      onUpdate(wishes);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

/**
 * Suscripción en tiempo real a la asignación privada del usuario actual.
 */
export function subscribeMyAssignment(giverUid, onUpdate, onError) {
  requireReady();
  return onSnapshot(
    doc(db, 'assignments', giverUid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate({ id: snap.id, ...snap.data() });
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

/**
 * Guarda un deseo nuevo o edita uno existente en un slot fijo ('1'..'5').
 */
export async function saveWish({
  uid,
  slot,
  name,
  description,
  imageUrl,
  imageBase64,
  productUrl,
  isNew,
  existingCreatedAt,
  currentCount
}) {
  requireReady();

  if (!WISH_SLOTS.includes(slot)) {
    throw new Error(`Solo puedes tener hasta ${MAX_WISHES} deseos.`);
  }

  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanDescription = typeof description === 'string' ? description.trim() : '';

  if (cleanName.length < 1 || cleanName.length > 120) {
    throw new Error('El nombre del deseo es obligatorio (máximo 120 caracteres).');
  }
  if (cleanDescription.length > 500) {
    throw new Error('La descripción no puede superar los 500 caracteres.');
  }

  const imageUrlCheck = validateHttpUrl(imageUrl || '');
  if (!imageUrlCheck.valid) {
    throw new Error(`Enlace de imagen inválido: ${imageUrlCheck.error}`);
  }

  const productUrlCheck = validateHttpUrl(productUrl || '');
  if (!productUrlCheck.valid) {
    throw new Error(`Enlace del producto inválido: ${productUrlCheck.error}`);
  }

  const cleanBase64 = typeof imageBase64 === 'string' ? imageBase64.trim() : '';
  if (cleanBase64 && !isSafeImageDataUrl(cleanBase64)) {
    throw new Error('La imagen cargada no tiene un formato válido.');
  }

  if (!imageUrlCheck.url && !cleanBase64 && !productUrlCheck.url) {
    throw new Error(
      'Agrega al menos uno de estos elementos: enlace de imagen, imagen desde tu dispositivo o enlace del producto.'
    );
  }

  const wishRef = doc(db, 'participants', uid, 'wishes', slot);
  const now = serverTimestamp();

  const payload = {
    slot,
    name: cleanName,
    description: cleanDescription,
    imageUrl: imageUrlCheck.url,
    imageBase64: cleanBase64,
    productUrl: productUrlCheck.url,
    createdAt: isNew ? now : existingCreatedAt || now,
    updatedAt: now
  };

  try {
    if (isNew) {
      const nextCount = Math.min(MAX_WISHES, Number(currentCount || 0) + 1);
      const batch = writeBatch(db);
      batch.set(wishRef, payload);
      batch.update(doc(db, 'participants', uid), {
        wishCount: nextCount,
        updatedAt: now
      });
      await batch.commit();
    } else {
      await setDoc(wishRef, payload);
    }
  } catch (error) {
    throw new Error(mapFirebaseError(error));
  }
}

/**
 * Elimina un deseo y actualiza el contador del participante en un batch atómico.
 */
export async function deleteWish({ uid, slot, currentCount }) {
  requireReady();
  if (!WISH_SLOTS.includes(slot)) {
    throw new Error('Deseo inválido.');
  }

  try {
    const nextCount = Math.max(0, Number(currentCount || 1) - 1);
    const batch = writeBatch(db);
    batch.delete(doc(db, 'participants', uid, 'wishes', slot));
    batch.update(doc(db, 'participants', uid), {
      wishCount: nextCount,
      updatedAt: serverTimestamp()
    });
    await batch.commit();
  } catch (error) {
    throw new Error(mapFirebaseError(error));
  }
}

/**
 * Acción de administrador: elimina un participante antes del sorteo junto con
 * su índice de nombre y sus posibles 5 slots de deseos (sin leer su contenido).
 */
export async function adminRemoveParticipant(participant) {
  requireReady();
  if (!participant?.uid || !participant?.slug) {
    throw new Error('Datos del participante incompletos.');
  }
  if (participant.uid === ADMIN_UID || participant.slug === ADMIN_RESERVED_SLUG) {
    throw new Error('No puedes eliminar al administrador del intercambio.');
  }

  const drawState = await getDrawStateOnce();
  if (drawState.status === 'drawn') {
    throw new Error('No se pueden eliminar participantes después de realizar el sorteo.');
  }

  try {
    const batch = writeBatch(db);
    for (const slot of WISH_SLOTS) {
      batch.delete(doc(db, 'participants', participant.uid, 'wishes', slot));
    }
    batch.delete(doc(db, 'participants', participant.uid));
    batch.delete(doc(db, 'nameIndex', participant.slug));
    await batch.commit();
  } catch (error) {
    throw new Error(mapFirebaseError(error));
  }
}

/**
 * Acción de administrador: ejecuta el sorteo de manera atómica con Fisher-Yates
 * criptográfico e impide doble ejecución.
 * Nunca devuelve ni expone quién le regala a quién.
 */
export async function adminExecuteDraw() {
  requireReady();

  const currentDraw = await getDrawStateOnce();
  if (currentDraw.status === 'drawn') {
    throw new Error('El sorteo ya fue realizado. Reinícialo primero si deseas volver a sortear.');
  }

  const participantsSnap = await getDocs(collection(db, 'participants'));
  const participants = participantsSnap.docs.map((d) => ({
    uid: d.id,
    name: d.data().name
  }));

  if (participants.length < MIN_PARTICIPANTS_FOR_DRAW) {
    throw new Error(
      `Se necesitan al menos ${MIN_PARTICIPANTS_FOR_DRAW} participantes inscritos para iniciar el sorteo.`
    );
  }

  const assignments = generateDrawAssignments(participants);
  const drawId = generateSecureId(12);
  const now = serverTimestamp();

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'meta', 'draw'), {
      status: 'drawn',
      drawId,
      participantCount: participants.length,
      drawnAt: now,
      updatedAt: now
    });

    for (const pair of assignments) {
      batch.set(doc(db, 'assignments', pair.giverUid), {
        giverUid: pair.giverUid,
        receiverUid: pair.receiverUid,
        receiverName: pair.receiverName,
        drawId,
        assignedAt: now
      });
    }

    await batch.commit();
    return {
      participantCount: participants.length,
      drawId
    };
  } catch (error) {
    throw new Error(mapFirebaseError(error));
  }
}

/**
 * Acción de administrador: reinicia el sorteo de manera atómica eliminando todas
 * las asignaciones por UID de participante sin leer ninguna asignación.
 */
export async function adminResetDraw() {
  requireReady();

  const currentDraw = await getDrawStateOnce();
  if (currentDraw.status !== 'drawn') {
    throw new Error('El sorteo aún no se ha realizado.');
  }

  try {
    const participantsSnap = await getDocs(collection(db, 'participants'));
    const batch = writeBatch(db);

    batch.set(doc(db, 'meta', 'draw'), {
      status: 'open',
      drawId: '',
      participantCount: 0,
      drawnAt: null,
      updatedAt: serverTimestamp()
    });

    for (const participantDoc of participantsSnap.docs) {
      batch.delete(doc(db, 'assignments', participantDoc.id));
    }

    await batch.commit();
  } catch (error) {
    throw new Error(mapFirebaseError(error));
  }
}
