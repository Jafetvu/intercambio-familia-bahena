const DEFAULT_MAX_DIMENSION = 800;
const DEFAULT_MAX_BYTES = 200 * 1024; // 200 KB
const MAX_INPUT_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

/**
 * Calcula el tamaño binario aproximado en bytes de un data URL base64.
 */
export function estimateBase64Bytes(dataUrl) {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.ceil((base64.length * 3) / 4) - padding;
}

/**
 * Carga un archivo File como HTMLImageElement con limpieza segura de ObjectURL.
 */
function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo leer la imagen seleccionada. Prueba con JPG, PNG o WebP.'));
    };

    img.src = objectUrl;
  });
}

/**
 * Calcula dimensiones proporcionales sin exceder maxDimension (sin agrandar imágenes pequeñas).
 */
function calculateTargetSize(width, height, maxDimension) {
  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return { width, height };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  };
}

/**
 * Dibuja la imagen en un canvas con fondo blanco (evita fondos negros al convertir PNG con transparencia).
 */
function renderToDataUrl(img, width, height, mimeType, quality) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tu navegador no soporta la compresión de imágenes con canvas.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  return canvas.toDataURL(mimeType, quality);
}

/**
 * Redimensiona y comprime una imagen seleccionada por el usuario en el navegador:
 * - Máximo 800 px de ancho o alto
 * - Máximo 200 KB en binario
 * - Devuelve base64 listo para guardar en Cloud Firestore
 */
export async function compressImageFile(
  file,
  { maxDimension = DEFAULT_MAX_DIMENSION, maxBytes = DEFAULT_MAX_BYTES } = {}
) {
  if (!(file instanceof File)) {
    throw new Error('Archivo inválido.');
  }

  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('Selecciona un archivo de imagen válido (JPG, PNG o WebP).');
  }

  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('La imagen original supera los 15 MB. Elige una imagen más ligera.');
  }

  const img = await loadImageFromFile(file);
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  if (!naturalWidth || !naturalHeight) {
    throw new Error('No se pudieron determinar las dimensiones de la imagen.');
  }

  const mimeType = 'image/jpeg';
  const dimensionSteps = [maxDimension, 640, 520, 420, 320].filter(
    (d, idx, arr) => d <= maxDimension && arr.indexOf(d) === idx
  );
  const qualitySteps = [0.85, 0.75, 0.65, 0.55, 0.45, 0.35, 0.25];

  let bestResult = null;

  for (const dim of dimensionSteps) {
    const { width, height } = calculateTargetSize(naturalWidth, naturalHeight, dim);

    for (const quality of qualitySteps) {
      const dataUrl = renderToDataUrl(img, width, height, mimeType, quality);
      const sizeBytes = estimateBase64Bytes(dataUrl);

      if (!bestResult || sizeBytes < bestResult.sizeBytes) {
        bestResult = { dataUrl, width, height, sizeBytes, mimeType };
      }

      if (sizeBytes <= maxBytes) {
        return { dataUrl, width, height, sizeBytes, mimeType };
      }
    }
  }

  throw new Error(
    'No fue posible comprimir la imagen por debajo de 200 KB sin perder demasiada calidad. Prueba con otra imagen.'
  );
}
