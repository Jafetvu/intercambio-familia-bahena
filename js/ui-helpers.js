import { isSafeHttpUrl, isSafeImageDataUrl } from './utils.js';

/**
 * Comprueba si el usuario prefiere movimiento reducido.
 */
export function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Genera copos de nieve ligeros (solo si no está activo prefers-reduced-motion).
 */
export function initSnowfall() {
  const container = document.getElementById('snow-container');
  if (!container || prefersReducedMotion()) return;

  container.textContent = '';
  const symbols = ['❄', '❅', '❆'];
  const count = window.innerWidth < 640 ? 16 : 28;

  const fragment = document.createDocumentFragment();
  for (let i = 0; i < count; i += 1) {
    const flake = document.createElement('span');
    flake.className = 'snowflake';
    flake.textContent = symbols[i % symbols.length];
    flake.style.setProperty('--left', `${((i * 37) % 98) + 1}%`);
    flake.style.setProperty('--size', `${10 + (i % 4) * 4}px`);
    flake.style.setProperty('--duration', `${10 + (i % 7) * 2.2}s`);
    flake.style.setProperty('--delay', `${-((i * 1.7) % 14)}s`);
    flake.style.setProperty('--drift', `${(i % 2 === 0 ? 1 : -1) * (14 + (i % 5) * 6)}px`);
    flake.style.setProperty('--opacity', `${0.35 + (i % 4) * 0.12}`);
    fragment.appendChild(flake);
  }
  container.appendChild(fragment);
}

/**
 * Muestra una notificación accesible tipo toast.
 */
export function showToast(message, type = 'info', durationMs = 4500) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
  toast.textContent = message;

  container.appendChild(toast);

  window.setTimeout(() => {
    toast.remove();
  }, durationMs);
}

/**
 * Cambia el estado de carga de un botón preservando su texto original.
 */
export function setButtonBusy(button, isBusy, busyText = 'Procesando…') {
  if (!button) return;
  if (isBusy) {
    if (!button.dataset.originalLabel) {
      button.dataset.originalLabel = button.textContent || '';
    }
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.textContent = busyText;
  } else {
    button.disabled = false;
    button.removeAttribute('aria-busy');
    if (button.dataset.originalLabel !== undefined) {
      button.textContent = button.dataset.originalLabel;
      delete button.dataset.originalLabel;
    }
  }
}

/**
 * Bloquea el scroll de fondo mientras exista al menos un modal abierto (esencial en celulares).
 */
export function syncModalBodyLock() {
  const hasOpenModal = Boolean(document.querySelector('.modal-backdrop:not([hidden])'));
  document.body.classList.toggle('modal-open', hasOpenModal);
}

/**
 * Controlador reutilizable de modal de confirmación simple y doble confirmación.
 */
export function createConfirmModalController() {
  const backdrop = document.getElementById('confirm-modal');
  const titleEl = document.getElementById('confirm-modal-title');
  const messageEl = document.getElementById('confirm-modal-message');
  const step2Box = document.getElementById('confirm-step2-box');
  const keywordLabel = document.getElementById('confirm-keyword-label');
  const keywordInput = document.getElementById('confirm-keyword-input');
  const step2Hint = document.getElementById('confirm-step2-hint');
  const errorEl = document.getElementById('confirm-modal-error');
  const btnCancel = document.getElementById('btn-confirm-cancel');
  const btnClose = document.getElementById('btn-close-confirm-modal');
  const btnAccept = document.getElementById('btn-confirm-accept');

  let resolver = null;
  let currentConfig = null;
  let currentStep = 1;
  let previousFocus = null;

  function close(result) {
    backdrop.hidden = true;
    syncModalBodyLock();
    errorEl.hidden = true;
    errorEl.textContent = '';
    step2Box.hidden = true;
    keywordInput.value = '';
    const done = resolver;
    resolver = null;
    currentConfig = null;
    currentStep = 1;

    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    }
    previousFocus = null;

    if (done) done(result);
  }

  function enterStep2() {
    currentStep = 2;
    titleEl.textContent = currentConfig.step2Title || 'Segunda confirmación obligatoria';
    messageEl.textContent =
      currentConfig.step2Message ||
      'Esta acción no se puede deshacer. Confirma nuevamente para continuar.';
    step2Box.hidden = false;
    keywordLabel.textContent = `Escribe ${currentConfig.keyword} para confirmar`;
    keywordInput.placeholder = currentConfig.keyword;
    keywordInput.value = '';
    step2Hint.textContent = `Debes escribir exactamente "${currentConfig.keyword}".`;
    btnAccept.textContent = currentConfig.step2ConfirmText || 'Confirmar definitivamente';
    errorEl.hidden = true;
    errorEl.textContent = '';
    keywordInput.focus();
  }

  btnAccept.addEventListener('click', () => {
    if (!currentConfig) return;

    if (currentConfig.doubleConfirm && currentStep === 1) {
      enterStep2();
      return;
    }

    if (currentConfig.doubleConfirm && currentStep === 2) {
      const typed = keywordInput.value.trim().toUpperCase();
      if (typed !== currentConfig.keyword.toUpperCase()) {
        errorEl.textContent = `Escribe exactamente "${currentConfig.keyword}" para continuar.`;
        errorEl.hidden = false;
        keywordInput.focus();
        return;
      }
    }

    close(true);
  });

  btnCancel.addEventListener('click', () => close(false));
  btnClose.addEventListener('click', () => close(false));

  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) {
      close(false);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !backdrop.hidden) {
      close(false);
    }
  });

  keywordInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      btnAccept.click();
    }
  });

  /**
   * Abre el modal y resuelve `true` si el usuario confirma, `false` si cancela.
   */
  return function askConfirm({
    title,
    message,
    confirmText = 'Confirmar',
    danger = false,
    doubleConfirm = false,
    step2Title = '',
    step2Message = '',
    step2ConfirmText = '',
    keyword = 'REINICIAR'
  }) {
    if (resolver) {
      close(false);
    }

    previousFocus = document.activeElement;
    currentStep = 1;
    currentConfig = {
      title,
      message,
      confirmText,
      danger,
      doubleConfirm,
      step2Title,
      step2Message,
      step2ConfirmText,
      keyword
    };

    titleEl.textContent = title;
    messageEl.textContent = message;
    step2Box.hidden = true;
    errorEl.hidden = true;
    errorEl.textContent = '';

    btnAccept.textContent = doubleConfirm ? 'Continuar (paso 1 de 2)' : confirmText;
    btnAccept.className = danger ? 'btn btn--primary' : 'btn btn--green';

    backdrop.hidden = false;
    syncModalBodyLock();
    btnCancel.focus();

    return new Promise((resolve) => {
      resolver = resolve;
    });
  };
}

/**
 * Crea un nodo de marcador de posición cuando una imagen no existe o falla al cargar.
 */
function createImagePlaceholder(message) {
  const placeholder = document.createElement('div');
  placeholder.className = 'image-placeholder';

  const icon = document.createElement('span');
  icon.className = 'image-placeholder-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = '🎁';

  const text = document.createElement('span');
  text.className = 'image-placeholder-text';
  text.textContent = message;

  placeholder.append(icon, text);
  return placeholder;
}

/**
 * Construye una tarjeta de deseo 100% segura usando solo DOM API + textContent.
 */
export function buildWishCardElement(
  wish,
  { editable = false, onEdit = null, onDelete = null } = {}
) {
  const article = document.createElement('article');
  article.className = 'wish-card';

  const ribbon = document.createElement('div');
  ribbon.className = 'wish-card-top-ribbon';
  ribbon.setAttribute('aria-hidden', 'true');
  article.appendChild(ribbon);

  // Área de imagen o marcador de posición
  const media = document.createElement('div');
  media.className = 'wish-media';

  const safeBase64 = isSafeImageDataUrl(wish.imageBase64) ? wish.imageBase64 : '';
  const safeImageUrl = isSafeHttpUrl(wish.imageUrl) ? wish.imageUrl : '';
  const imageSrc = safeBase64 || safeImageUrl;

  if (imageSrc) {
    const img = document.createElement('img');
    img.src = imageSrc;
    img.alt = `Imagen de referencia: ${wish.name || 'deseo navideño'}`;
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => {
      media.textContent = '';
      media.appendChild(
        createImagePlaceholder('No se pudo cargar la imagen del enlace proporcionado.')
      );
    });
    media.appendChild(img);
  } else {
    media.appendChild(createImagePlaceholder('Idea de regalo con enlace de producto'));
  }

  article.appendChild(media);

  // Contenido textual (siempre escapado con textContent)
  const body = document.createElement('div');
  body.className = 'wish-body';

  const titleRow = document.createElement('div');
  titleRow.className = 'wish-title-row';

  const title = document.createElement('h4');
  title.className = 'wish-name';
  title.textContent = wish.name || 'Deseo sin título';

  const slotTag = document.createElement('span');
  slotTag.className = 'wish-slot-tag';
  slotTag.textContent = `#${wish.slot || wish.id || ''}`;

  titleRow.append(title, slotTag);
  body.appendChild(titleRow);

  if (wish.description && wish.description.trim()) {
    const desc = document.createElement('p');
    desc.className = 'wish-description';
    desc.textContent = wish.description;
    body.appendChild(desc);
  }

  // Pie de tarjeta: botón "Ver producto" y botones de edición si es dueño
  const hasProductUrl = isSafeHttpUrl(wish.productUrl);
  if (hasProductUrl || editable) {
    const footer = document.createElement('div');
    footer.className = 'wish-footer';

    if (hasProductUrl) {
      const link = document.createElement('a');
      link.className = 'btn btn--green btn--sm';
      link.href = wish.productUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Ver producto';
      footer.appendChild(link);
    }

    if (editable) {
      const ownerActions = document.createElement('div');
      ownerActions.className = 'wish-owner-actions';

      const btnEdit = document.createElement('button');
      btnEdit.type = 'button';
      btnEdit.className = 'btn btn--outline btn--sm';
      btnEdit.textContent = 'Editar';
      btnEdit.addEventListener('click', () => {
        if (onEdit) onEdit(wish);
      });

      const btnDelete = document.createElement('button');
      btnDelete.type = 'button';
      btnDelete.className = 'btn btn--danger-outline btn--sm';
      btnDelete.textContent = 'Eliminar';
      btnDelete.addEventListener('click', () => {
        if (onDelete) onDelete(wish);
      });

      ownerActions.append(btnEdit, btnDelete);
      footer.appendChild(ownerActions);
    }

    body.appendChild(footer);
  }

  article.appendChild(body);
  return article;
}
