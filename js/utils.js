import {
  AUTH_EMAIL_DOMAIN,
  ADMIN_RESERVED_SLUG,
  ADMIN_AUTH_EMAIL,
  ADMIN_DISPLAY_NAME
} from './firebase-config.js';

/**
 * Limpia espacios extra al inicio, fin y entre palabras.
 */
export function cleanDisplayName(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ');
}

/**
 * Normaliza un nombre para detectar duplicados:
 * - Elimina espacios extra
 * - Remueve acentos y diacríticos (NFD)
 * - Convierte a minúsculas
 */
export function normalizeName(raw) {
  return cleanDisplayName(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Convierte un nombre normalizado en un identificador seguro (slug)
 * válido tanto para ID de documento en Firestore como para correo ficticio.
 */
export function nameToSlug(raw) {
  return normalizeName(raw)
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .replace(/\.{2,}/g, '.');
}

/**
 * Genera el correo ficticio interno para Firebase Authentication.
 */
export function nameToAuthEmail(raw) {
  const slug = nameToSlug(raw);
  return `${slug}@${AUTH_EMAIL_DOMAIN}`;
}

/**
 * Valida el nombre de un participante para registro o inicio de sesión.
 */
export function validateParticipantName(raw, { isRegistration = false } = {}) {
  const displayName = cleanDisplayName(raw);
  const normalizedName = normalizeName(displayName);
  const slug = nameToSlug(displayName);
  const lowerRaw = displayName.toLowerCase();

  // Permite que Jafet inicie sesión escribiendo "Jafet" o su correo real de Firebase Auth
  if (!isRegistration && (slug === ADMIN_RESERVED_SLUG || lowerRaw === ADMIN_AUTH_EMAIL.toLowerCase())) {
    return {
      valid: true,
      displayName: ADMIN_DISPLAY_NAME,
      normalizedName: ADMIN_RESERVED_SLUG,
      slug: ADMIN_RESERVED_SLUG,
      email: ADMIN_AUTH_EMAIL,
      error: ''
    };
  }

  if (displayName.length < 2) {
    return {
      valid: false,
      error: 'Escribe un nombre de al menos 2 caracteres.'
    };
  }

  if (displayName.length > 60) {
    return {
      valid: false,
      error: 'El nombre no puede superar los 60 caracteres.'
    };
  }

  if (slug.length < 2) {
    return {
      valid: false,
      error: 'El nombre debe incluir al menos 2 letras o números.'
    };
  }

  if (
    isRegistration &&
    (slug === ADMIN_RESERVED_SLUG ||
      normalizedName === ADMIN_RESERVED_SLUG ||
      lowerRaw === ADMIN_AUTH_EMAIL.toLowerCase())
  ) {
    return {
      valid: false,
      error: 'El nombre "Jafet" está reservado para el administrador. Si eres Jafet, inicia sesión.'
    };
  }

  return {
    valid: true,
    displayName,
    normalizedName,
    slug,
    email: `${slug}@${AUTH_EMAIL_DOMAIN}`,
    error: ''
  };
}

/**
 * Valida un PIN numérico de mínimo 6 dígitos.
 */
export function validatePin(rawPin) {
  const pin = typeof rawPin === 'string' ? rawPin.trim() : '';
  if (!/^\d+$/.test(pin)) {
    return {
      valid: false,
      error: 'El PIN debe contener únicamente dígitos numéricos (0-9).'
    };
  }
  if (pin.length < 6) {
    return {
      valid: false,
      error: 'El PIN debe tener al menos 6 dígitos.'
    };
  }
  if (pin.length > 20) {
    return {
      valid: false,
      error: 'El PIN no puede superar los 20 dígitos.'
    };
  }
  return { valid: true, pin, error: '' };
}

/**
 * Valida que una URL sea estrictamente http:// o https://.
 * Rechaza javascript:, data:, file:, etc.
 */
export function validateHttpUrl(rawUrl) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    return { valid: true, url: '', error: '' };
  }
  if (trimmed.length > 2000) {
    return {
      valid: false,
      url: '',
      error: 'El enlace es demasiado largo (máximo 2000 caracteres).'
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        url: '',
        error: 'Solo se permiten enlaces que empiecen con http:// o https://.'
      };
    }
    return { valid: true, url: parsed.href, error: '' };
  } catch {
    return {
      valid: false,
      url: '',
      error: 'Ingresa un enlace válido (ejemplo: https://tienda.com/producto).'
    };
  }
}

/**
 * Comprueba si una cadena es una URL http(s) válida (para renderizado seguro).
 */
export function isSafeHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  return validateHttpUrl(value).valid;
}

/**
 * Comprueba si una cadena es una imagen base64 segura permitida.
 */
export function isSafeImageDataUrl(value) {
  if (typeof value !== 'string' || !value) return false;
  return /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(value);
}

/**
 * Genera un identificador aleatorio hexadecimal usando crypto.getRandomValues.
 */
export function generateSecureId(byteLength = 12) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Formatea bytes a una cadena legible (B / KB / MB).
 */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Formatea una marca de tiempo de Firestore o Date en español.
 */
export function formatDateTime(ts) {
  if (!ts) return '';
  const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(date);
}

/**
 * Traduce errores de Firebase Auth y Firestore a mensajes claros en español.
 */
export function mapFirebaseError(error) {
  const code = error?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Ese nombre ya está registrado en el intercambio. Si ya te inscribiste antes, inicia sesión con tu PIN.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Nombre o PIN incorrectos. Verifica tus datos e intenta de nuevo.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos fallidos. Espera unos minutos antes de volver a intentarlo.';
    case 'auth/network-request-failed':
      return 'Sin conexión a internet. Revisa tu red e intenta nuevamente.';
    case 'auth/weak-password':
      return 'El PIN debe tener al menos 6 dígitos.';
    case 'auth/operation-not-allowed':
      return 'El acceso con correo/contraseña no está habilitado en Firebase Authentication.';
    case 'permission-denied':
      return 'No tienes permisos para realizar esta acción o las inscripciones ya están cerradas.';
    case 'unavailable':
      return 'El servicio no está disponible temporalmente. Intenta en unos segundos.';
    default:
      return error?.message || 'Ocurrió un error inesperado. Intenta de nuevo.';
  }
}
