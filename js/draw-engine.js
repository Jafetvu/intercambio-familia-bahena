import { MIN_PARTICIPANTS_FOR_DRAW } from './firebase-config.js';

/**
 * Devuelve un entero aleatorio criptográficamente seguro en el rango [0, maxExclusive)
 * usando rechazo de muestras (rejection sampling) para eliminar el sesgo de módulo.
 */
export function secureRandomInt(maxExclusive) {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new Error('maxExclusive debe ser un entero positivo.');
  }
  if (maxExclusive === 1) return 0;

  const uint32Range = 0x100000000; // 2^32
  const limit = Math.floor(uint32Range / maxExclusive) * maxExclusive;
  const buffer = new Uint32Array(1);
  let value;

  do {
    crypto.getRandomValues(buffer);
    value = buffer[0];
  } while (value >= limit);

  return value % maxExclusive;
}

/**
 * Mezcla un arreglo con el algoritmo Fisher-Yates utilizando crypto.getRandomValues.
 * No muta el arreglo original.
 */
export function fisherYatesShuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = secureRandomInt(i + 1);
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

/**
 * Genera las asignaciones cíclicas del intercambio navideño:
 * - Valida mínimo 3 participantes únicos.
 * - Mezcla con Fisher-Yates criptográfico.
 * - Asigna a cada persona la siguiente en la lista (el último le regala al primero).
 * - Verifica invariantes: nadie se regala a sí mismo, cada uno da y recibe exactamente 1 regalo.
 */
export function generateDrawAssignments(participants) {
  if (!Array.isArray(participants) || participants.length < MIN_PARTICIPANTS_FOR_DRAW) {
    throw new Error(
      `Se necesitan al menos ${MIN_PARTICIPANTS_FOR_DRAW} participantes para iniciar el sorteo.`
    );
  }

  const seenUids = new Set();
  for (const participant of participants) {
    if (!participant?.uid || !participant?.name) {
      throw new Error('Lista de participantes inválida.');
    }
    if (seenUids.has(participant.uid)) {
      throw new Error('Se detectó un participante duplicado en la lista del sorteo.');
    }
    seenUids.add(participant.uid);
  }

  const shuffled = fisherYatesShuffle(participants);
  const assignments = shuffled.map((giver, index) => {
    const receiver = shuffled[(index + 1) % shuffled.length];
    return {
      giverUid: giver.uid,
      receiverUid: receiver.uid,
      receiverName: receiver.name
    };
  });

  // Verificación formal de invariantes del sorteo
  const givers = new Set();
  const receivers = new Set();

  for (const pair of assignments) {
    if (pair.giverUid === pair.receiverUid) {
      throw new Error('Error interno de sorteo: asignación a sí mismo detectada.');
    }
    givers.add(pair.giverUid);
    receivers.add(pair.receiverUid);
  }

  if (givers.size !== participants.length || receivers.size !== participants.length) {
    throw new Error('Error interno de sorteo: las asignaciones no forman un ciclo completo.');
  }

  return assignments;
}
