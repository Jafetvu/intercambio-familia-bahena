import {
  ADMIN_UID,
  MAX_WISHES,
  MIN_PARTICIPANTS_FOR_DRAW
} from './firebase-config.js';
import {
  adminRemoveParticipant,
  adminExecuteDraw,
  adminResetDraw
} from './firebase-service.js';
import { setButtonBusy, showToast } from './ui-helpers.js';

/**
 * Controlador del panel de administrador (solo visible y funcional para Jafet).
 * Nunca consulta ni muestra quién le regala a quién.
 */
export function createAdminController({ confirmAction }) {
  const statTotal = document.getElementById('admin-stat-total');
  const statStatus = document.getElementById('admin-stat-status');
  const drawHint = document.getElementById('admin-draw-hint');
  const btnStartDraw = document.getElementById('btn-start-draw');
  const btnResetDraw = document.getElementById('btn-reset-draw');
  const participantsList = document.getElementById('admin-participants-list');

  let currentParticipants = [];
  let currentDrawState = { status: 'open' };
  let isBusy = false;

  function updateControls() {
    const count = currentParticipants.length;
    const isDrawn = currentDrawState.status === 'drawn';

    statTotal.textContent = String(count);
    statStatus.textContent = isDrawn ? 'Sorteo realizado' : 'Inscripciones abiertas';

    btnStartDraw.disabled = isBusy || isDrawn || count < MIN_PARTICIPANTS_FOR_DRAW;
    btnResetDraw.disabled = isBusy || !isDrawn;

    if (isDrawn) {
      drawHint.textContent =
        'El sorteo está activo y las inscripciones están cerradas. Cada participante puede abrir su caja de regalo en "Mi sorteo".';
    } else if (count < MIN_PARTICIPANTS_FOR_DRAW) {
      const missing = MIN_PARTICIPANTS_FOR_DRAW - count;
      drawHint.textContent = `Falta${missing === 1 ? '' : 'n'} ${missing} participante${
        missing === 1 ? '' : 's'
      } más para habilitar el sorteo (mínimo ${MIN_PARTICIPANTS_FOR_DRAW}).`;
    } else {
      drawHint.textContent = `Listo para sortear entre ${count} participantes. Al iniciar se cerrarán las inscripciones automáticamente.`;
    }
  }

  function renderParticipantRows() {
    const isDrawn = currentDrawState.status === 'drawn';
    participantsList.textContent = '';

    if (currentParticipants.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'text-muted';
      empty.textContent = 'Aún no hay participantes inscritos.';
      participantsList.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();

    for (const participant of currentParticipants) {
      const row = document.createElement('div');
      row.className = 'admin-participant-row';

      const info = document.createElement('div');
      info.className = 'admin-participant-meta';

      const nameEl = document.createElement('strong');
      nameEl.className = 'participant-name';
      nameEl.textContent = participant.name;
      info.appendChild(nameEl);

      if (participant.uid === ADMIN_UID || participant.isAdmin) {
        const adminBadge = document.createElement('span');
        adminBadge.className = 'badge badge--gold';
        adminBadge.textContent = 'Admin';
        info.appendChild(adminBadge);
      }

      const wishesCount = Number(participant.wishCount || 0);
      const wishBadge = document.createElement('span');
      wishBadge.className = wishesCount > 0 ? 'badge badge--green' : 'badge badge--soft';
      wishBadge.textContent = `${wishesCount}/${MAX_WISHES} deseos`;
      info.appendChild(wishBadge);

      row.appendChild(info);

      if (!isDrawn && participant.uid !== ADMIN_UID) {
        const btnDelete = document.createElement('button');
        btnDelete.type = 'button';
        btnDelete.className = 'btn btn--danger-outline btn--sm';
        btnDelete.textContent = 'Eliminar';
        btnDelete.disabled = isBusy;
        btnDelete.addEventListener('click', () => handleRemoveParticipant(participant, btnDelete));
        row.appendChild(btnDelete);
      }

      fragment.appendChild(row);
    }

    participantsList.appendChild(fragment);
  }

  async function handleRemoveParticipant(participant, triggerBtn) {
    const confirmed = await confirmAction({
      title: 'Eliminar participante',
      message: `¿Seguro que deseas eliminar a "${participant.name}" de la lista del intercambio?\n\nTambién se borrarán sus deseos guardados.`,
      confirmText: 'Sí, eliminar participante',
      danger: true
    });

    if (!confirmed) return;

    isBusy = true;
    setButtonBusy(triggerBtn, true, 'Eliminando…');
    updateControls();

    try {
      await adminRemoveParticipant(participant);
      showToast(`"${participant.name}" fue eliminado de la lista.`, 'success');
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      isBusy = false;
      updateControls();
      renderParticipantRows();
    }
  }

  btnStartDraw.addEventListener('click', async () => {
    const count = currentParticipants.length;
    if (count < MIN_PARTICIPANTS_FOR_DRAW || currentDrawState.status === 'drawn') {
      return;
    }

    const confirmed = await confirmAction({
      title: 'Iniciar sorteo navideño',
      message: `Se realizará el sorteo aleatorio entre los ${count} participantes inscritos.\n\nAl confirmar:\n• Se cerrarán las inscripciones.\n• Nadie se regalará a sí mismo.\n• Cada persona verá únicamente a quién le debe regalar.`,
      confirmText: 'Sí, iniciar sorteo',
      danger: false
    });

    if (!confirmed) return;

    isBusy = true;
    setButtonBusy(btnStartDraw, true, 'Realizando sorteo…');
    updateControls();

    try {
      const result = await adminExecuteDraw();
      showToast(
        `¡Sorteo completado con ${result.participantCount} participantes! Ya puedes abrir tu regalo en "Mi sorteo".`,
        'success',
        6000
      );
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      isBusy = false;
      setButtonBusy(btnStartDraw, false);
      updateControls();
    }
  });

  btnResetDraw.addEventListener('click', async () => {
    if (currentDrawState.status !== 'drawn') return;

    const confirmed = await confirmAction({
      title: 'Reiniciar sorteo (paso 1 de 2)',
      message:
        '¿Estás seguro de que deseas reiniciar el sorteo actual?\n\nEsto borrará TODAS las asignaciones secretas y volverá a abrir las inscripciones. Las listas de deseos de cada participante se conservarán.',
      danger: true,
      doubleConfirm: true,
      step2Title: 'Confirmación definitiva (paso 2 de 2)',
      step2Message:
        'Esta acción invalidará el sorteo que los participantes ya pudieron haber visto. Para confirmar, escribe la palabra REINICIAR.',
      step2ConfirmText: 'Reiniciar sorteo ahora',
      keyword: 'REINICIAR'
    });

    if (!confirmed) return;

    isBusy = true;
    setButtonBusy(btnResetDraw, true, 'Reiniciando…');
    updateControls();

    try {
      await adminResetDraw();
      showToast('Sorteo reiniciado. Las inscripciones están abiertas nuevamente.', 'success', 5500);
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      isBusy = false;
      setButtonBusy(btnResetDraw, false);
      updateControls();
    }
  });

  function render({ participants, drawState }) {
    currentParticipants = Array.isArray(participants) ? participants : [];
    currentDrawState = drawState || { status: 'open' };
    updateControls();
    renderParticipantRows();
  }

  return {
    render
  };
}
