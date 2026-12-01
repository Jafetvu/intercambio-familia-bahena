import { MAX_WISHES, WISH_SLOTS } from './firebase-config.js';
import { saveWish, deleteWish } from './firebase-service.js';
import { compressImageFile } from './image-compressor.js';
import { formatBytes, validateHttpUrl } from './utils.js';
import { buildWishCardElement, setButtonBusy, showToast, syncModalBodyLock } from './ui-helpers.js';

/**
 * Controlador de la sección "Mis deseos" y del modal de alta/edición.
 */
export function createWishlistController({ getCurrentUser, confirmAction }) {
  const grid = document.getElementById('my-wishes-grid');
  const emptyState = document.getElementById('my-wishes-empty');
  const limitBanner = document.getElementById('my-wishes-limit-banner');
  const counterEl = document.getElementById('wish-counter');
  const navBadge = document.getElementById('nav-wish-badge');
  const waitingWishCount = document.getElementById('waiting-wish-count');
  const btnAdd = document.getElementById('btn-add-wish');

  // Elementos del modal
  const modal = document.getElementById('wish-modal');
  const modalTitle = document.getElementById('wish-modal-title');
  const btnCloseModal = document.getElementById('btn-close-wish-modal');
  const btnCancel = document.getElementById('btn-cancel-wish');
  const form = document.getElementById('wish-form');
  const inputName = document.getElementById('wish-name');
  const inputDesc = document.getElementById('wish-description');
  const inputImageUrl = document.getElementById('wish-image-url');
  const inputImageFile = document.getElementById('wish-image-file');
  const fileMeta = document.getElementById('wish-image-file-meta');
  const btnClearUploaded = document.getElementById('btn-clear-uploaded-image');
  const previewWrapper = document.getElementById('wish-preview-wrapper');
  const previewImg = document.getElementById('wish-preview-img');
  const previewFallback = document.getElementById('wish-preview-fallback');
  const inputProductUrl = document.getElementById('wish-product-url');
  const formError = document.getElementById('wish-form-error');
  const btnSave = document.getElementById('btn-save-wish');

  let myWishes = [];
  let editingWish = null;
  let uploadedBase64 = '';
  let isCompressing = false;
  let previewDebounceTimer = null;
  let previousFocus = null;

  function findFirstFreeSlot() {
    const usedSlots = new Set(myWishes.map((w) => String(w.slot || w.id)));
    return WISH_SLOTS.find((slot) => !usedSlots.has(slot)) || null;
  }

  function showFormError(message) {
    formError.textContent = message;
    formError.hidden = !message;
  }

  function updateImagePreview() {
    const rawUrl = inputImageUrl.value.trim();

    if (uploadedBase64) {
      previewWrapper.hidden = false;
      previewFallback.hidden = true;
      previewImg.hidden = false;
      previewImg.src = uploadedBase64;
      btnClearUploaded.hidden = false;
      return;
    }

    btnClearUploaded.hidden = true;

    if (!rawUrl) {
      previewWrapper.hidden = true;
      previewImg.removeAttribute('src');
      previewFallback.hidden = true;
      return;
    }

    const urlCheck = validateHttpUrl(rawUrl);
    if (!urlCheck.valid) {
      previewWrapper.hidden = false;
      previewImg.hidden = true;
      previewFallback.hidden = false;
      return;
    }

    previewWrapper.hidden = false;
    previewFallback.hidden = true;
    previewImg.hidden = false;
    previewImg.src = urlCheck.url;
  }

  previewImg.addEventListener('error', () => {
    if (!previewWrapper.hidden) {
      previewImg.hidden = true;
      previewFallback.hidden = false;
    }
  });

  previewImg.addEventListener('load', () => {
    previewImg.hidden = false;
    previewFallback.hidden = true;
  });

  function openModal(wishToEdit = null) {
    if (!wishToEdit && myWishes.length >= MAX_WISHES) {
      showToast(`Ya tienes el máximo de ${MAX_WISHES} deseos.`, 'info');
      return;
    }

    previousFocus = document.activeElement;
    editingWish = wishToEdit;
    uploadedBase64 = wishToEdit?.imageBase64 || '';

    modalTitle.textContent = wishToEdit ? 'Editar deseo' : 'Agregar deseo';
    inputName.value = wishToEdit?.name || '';
    inputDesc.value = wishToEdit?.description || '';
    inputImageUrl.value = wishToEdit?.imageUrl || '';
    inputProductUrl.value = wishToEdit?.productUrl || '';
    inputImageFile.value = '';
    fileMeta.textContent = uploadedBase64
      ? 'Imagen guardada desde dispositivo. Puedes subir otra para reemplazarla.'
      : 'Se redimensiona y comprime automáticamente en tu navegador (máx. 800 px y 200 KB).';

    showFormError('');
    updateImagePreview();

    modal.hidden = false;
    syncModalBodyLock();
    inputName.focus();
  }

  function closeModal() {
    modal.hidden = true;
    syncModalBodyLock();
    editingWish = null;
    uploadedBase64 = '';
    inputImageFile.value = '';
    showFormError('');
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    }
    previousFocus = null;
  }

  inputImageUrl.addEventListener('input', () => {
    window.clearTimeout(previewDebounceTimer);
    previewDebounceTimer = window.setTimeout(updateImagePreview, 300);
  });

  inputImageUrl.addEventListener('blur', updateImagePreview);

  inputImageFile.addEventListener('change', async () => {
    const file = inputImageFile.files?.[0];
    if (!file) return;

    showFormError('');
    isCompressing = true;
    fileMeta.textContent = 'Optimizando imagen en tu navegador…';
    setButtonBusy(btnSave, true, 'Comprimiendo…');

    try {
      const result = await compressImageFile(file);
      uploadedBase64 = result.dataUrl;
      fileMeta.textContent = `Imagen lista: ${result.width}×${result.height} px · ${formatBytes(
        result.sizeBytes
      )}`;
      updateImagePreview();
    } catch (error) {
      uploadedBase64 = '';
      inputImageFile.value = '';
      fileMeta.textContent =
        'Se redimensiona y comprime automáticamente en tu navegador (máx. 800 px y 200 KB).';
      showFormError(error.message);
      updateImagePreview();
    } finally {
      isCompressing = false;
      setButtonBusy(btnSave, false);
    }
  });

  btnClearUploaded.addEventListener('click', () => {
    uploadedBase64 = '';
    inputImageFile.value = '';
    fileMeta.textContent =
      'Se redimensiona y comprime automáticamente en tu navegador (máx. 800 px y 200 KB).';
    updateImagePreview();
  });

  btnAdd.addEventListener('click', () => openModal(null));
  btnCloseModal.addEventListener('click', closeModal);
  btnCancel.addEventListener('click', closeModal);

  modal.addEventListener('click', (event) => {
    if (event.target === modal) {
      closeModal();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !modal.hidden) {
      closeModal();
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (isCompressing) return;

    const user = getCurrentUser();
    if (!user) return;

    showFormError('');

    const name = inputName.value.trim();
    const description = inputDesc.value.trim();
    const rawImageUrl = inputImageUrl.value.trim();
    const rawProductUrl = inputProductUrl.value.trim();

    if (!name) {
      showFormError('Escribe el nombre de tu deseo.');
      inputName.focus();
      return;
    }

    const imgCheck = validateHttpUrl(rawImageUrl);
    if (!imgCheck.valid) {
      showFormError(`Enlace de imagen: ${imgCheck.error}`);
      inputImageUrl.focus();
      return;
    }

    const prodCheck = validateHttpUrl(rawProductUrl);
    if (!prodCheck.valid) {
      showFormError(`Enlace del producto: ${prodCheck.error}`);
      inputProductUrl.focus();
      return;
    }

    if (!imgCheck.url && !uploadedBase64 && !prodCheck.url) {
      showFormError(
        'Incluye al menos uno de estos elementos: enlace de imagen, imagen subida o enlace del producto.'
      );
      return;
    }

    const isNew = !editingWish;
    const slot = isNew ? findFirstFreeSlot() : String(editingWish.slot || editingWish.id);
    if (!slot) {
      showFormError(`Ya alcanzaste el límite máximo de ${MAX_WISHES} deseos.`);
      return;
    }

    setButtonBusy(btnSave, true, 'Guardando…');

    try {
      await saveWish({
        uid: user.uid,
        slot,
        name,
        description,
        imageUrl: imgCheck.url,
        imageBase64: uploadedBase64,
        productUrl: prodCheck.url,
        isNew,
        existingCreatedAt: editingWish?.createdAt || null,
        currentCount: myWishes.length
      });

      closeModal();
      showToast(isNew ? 'Deseo agregado a tu lista.' : 'Deseo actualizado correctamente.', 'success');
    } catch (error) {
      showFormError(error.message);
    } finally {
      setButtonBusy(btnSave, false);
    }
  });

  async function handleDeleteWish(wish) {
    const user = getCurrentUser();
    if (!user) return;

    const confirmed = await confirmAction({
      title: 'Eliminar deseo',
      message: `¿Seguro que deseas eliminar "${wish.name}" de tu lista de deseos?`,
      confirmText: 'Sí, eliminar',
      danger: true
    });

    if (!confirmed) return;

    try {
      await deleteWish({
        uid: user.uid,
        slot: String(wish.slot || wish.id),
        currentCount: myWishes.length
      });
      showToast('Deseo eliminado.', 'success');
    } catch (error) {
      showToast(error.message, 'error');
    }
  }

  function render(wishes) {
    myWishes = Array.isArray(wishes) ? wishes : [];
    const countText = `${myWishes.length}/${MAX_WISHES}`;

    counterEl.textContent = `${countText} deseos`;
    navBadge.textContent = countText;
    waitingWishCount.textContent = countText;

    const reachedLimit = myWishes.length >= MAX_WISHES;
    btnAdd.disabled = reachedLimit;
    limitBanner.hidden = !reachedLimit;
    emptyState.hidden = myWishes.length > 0;

    grid.textContent = '';
    const fragment = document.createDocumentFragment();
    for (const wish of myWishes) {
      fragment.appendChild(
        buildWishCardElement(wish, {
          editable: true,
          onEdit: (w) => openModal(w),
          onDelete: handleDeleteWish
        })
      );
    }
    grid.appendChild(fragment);
  }

  function reset() {
    render([]);
    if (!modal.hidden) {
      closeModal();
    }
  }

  return {
    render,
    reset
  };
}
