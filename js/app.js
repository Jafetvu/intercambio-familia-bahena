import { ADMIN_UID } from './firebase-config.js';
import {
  initFirebase,
  isAdminUser,
  subscribeAuthState,
  subscribeDrawState,
  subscribeParticipants,
  subscribeWishes,
  subscribeMyAssignment,
  registerParticipant,
  loginParticipant,
  logoutParticipant,
  ensureAdminParticipantProfile,
  reEnrollParticipant
} from './firebase-service.js';
import { formatDateTime } from './utils.js';
import {
  initSnowfall,
  prefersReducedMotion,
  showToast,
  setButtonBusy,
  createConfirmModalController,
  buildWishCardElement
} from './ui-helpers.js';
import { createWishlistController } from './wishlist-ui.js';
import { createAdminController } from './admin-ui.js';

// ============================================================================
// Estado central de la aplicación
// ============================================================================
const state = {
  user: null,
  isAdmin: false,
  drawState: { status: 'open', drawId: '', participantCount: 0, drawnAt: null },
  participants: [],
  participantsLoaded: false,
  myProfile: null,
  myAssignment: null,
  recipientWishes: [],
  activeTab: 'draw',
  isOpeningGift: false
};

// Desuscripciones activas de Firestore
const unsubs = {
  drawState: null,
  participants: null,
  myWishes: null,
  myAssignment: null,
  recipientWishes: null
};

// ============================================================================
// Referencias del DOM
// ============================================================================
const dom = {
  configWarning: document.getElementById('config-warning'),
  appLoading: document.getElementById('app-loading'),
  appLoadingText: document.getElementById('app-loading-text'),
  authView: document.getElementById('auth-view'),
  removedView: document.getElementById('removed-view'),
  removedMessage: document.getElementById('removed-view-message'),
  reenrollForm: document.getElementById('reenroll-form'),
  reenrollName: document.getElementById('reenroll-name'),
  reenrollError: document.getElementById('reenroll-error'),
  btnReenrollSubmit: document.getElementById('btn-reenroll-submit'),
  dashboardView: document.getElementById('dashboard-view'),

  // Header
  userHeaderControls: document.getElementById('user-header-controls'),
  headerUserName: document.getElementById('header-user-name'),
  headerAdminBadge: document.getElementById('header-admin-badge'),
  btnLogout: document.getElementById('btn-logout'),

  // Auth
  authDrawClosedBanner: document.getElementById('auth-draw-closed-banner'),
  tabLogin: document.getElementById('tab-login'),
  tabRegister: document.getElementById('tab-register'),
  panelLogin: document.getElementById('panel-login'),
  panelRegister: document.getElementById('panel-register'),
  loginName: document.getElementById('login-name'),
  loginPin: document.getElementById('login-pin'),
  loginError: document.getElementById('login-error'),
  btnLoginSubmit: document.getElementById('btn-login-submit'),
  registerName: document.getElementById('register-name'),
  registerPin: document.getElementById('register-pin'),
  registerPinConfirm: document.getElementById('register-pin-confirm'),
  registerError: document.getElementById('register-error'),
  btnRegisterSubmit: document.getElementById('btn-register-submit'),

  // Navegación principal
  navTabs: Array.from(document.querySelectorAll('.nav-tab')),
  navAdmin: document.getElementById('nav-admin'),
  navParticipantsBadge: document.getElementById('nav-participants-badge'),
  panels: {
    draw: document.getElementById('section-draw'),
    wishes: document.getElementById('section-wishes'),
    participants: document.getElementById('section-participants'),
    admin: document.getElementById('section-admin')
  },

  // Mi sorteo
  drawWaitingBox: document.getElementById('draw-waiting-box'),
  waitingParticipantCount: document.getElementById('waiting-participant-count'),
  btnGoWishes: document.getElementById('btn-go-wishes'),
  drawResultBox: document.getElementById('draw-result-box'),
  giftUnopened: document.getElementById('gift-unopened'),
  giftBoxBtn: document.getElementById('gift-box-btn'),
  btnOpenGiftText: document.getElementById('btn-open-gift-text'),
  giftRevealed: document.getElementById('gift-revealed'),
  assignedRecipientName: document.getElementById('assigned-recipient-name'),
  assignedDrawDate: document.getElementById('assigned-draw-date'),
  btnReplayGift: document.getElementById('btn-replay-gift'),
  recipientWishesHeading: document.getElementById('recipient-wishes-heading'),
  recipientWishesLoading: document.getElementById('recipient-wishes-loading'),
  recipientWishesEmpty: document.getElementById('recipient-wishes-empty'),
  recipientWishesGrid: document.getElementById('recipient-wishes-grid'),

  // Participantes
  participantsList: document.getElementById('participants-list'),
  participantsDrawStatusPill: document.getElementById('participants-draw-status-pill')
};

const confirmAction = createConfirmModalController();
const wishlistCtrl = createWishlistController({
  getCurrentUser: () => state.user,
  confirmAction
});
const adminCtrl = createAdminController({ confirmAction });

// ============================================================================
// Helpers de vista y almacenamiento local de apertura de regalo
// ============================================================================

function getRevealStorageKey(uid, drawId) {
  return `intercambio_navideno_revealed_${uid}_${drawId}`;
}

function isGiftRevealedLocally(uid, drawId) {
  if (!uid || !drawId) return false;
  try {
    return window.localStorage.getItem(getRevealStorageKey(uid, drawId)) === '1';
  } catch {
    return false;
  }
}

function markGiftRevealedLocally(uid, drawId) {
  if (!uid || !drawId) return;
  try {
    window.localStorage.setItem(getRevealStorageKey(uid, drawId), '1');
  } catch {
    // Ignorar si localStorage no está disponible en modo privado estricto
  }
}

function showMainScreen(screenName) {
  dom.appLoading.hidden = screenName !== 'loading';
  dom.authView.hidden = screenName !== 'auth';
  dom.removedView.hidden = screenName !== 'removed';
  dom.dashboardView.hidden = screenName !== 'dashboard';
  document.body.classList.toggle('has-dashboard', screenName === 'dashboard');
}

function setAuthTab(tab) {
  const isLogin = tab === 'login';
  dom.tabLogin.classList.toggle('is-active', isLogin);
  dom.tabLogin.setAttribute('aria-selected', String(isLogin));
  dom.panelLogin.hidden = !isLogin;

  dom.tabRegister.classList.toggle('is-active', !isLogin);
  dom.tabRegister.setAttribute('aria-selected', String(!isLogin));
  dom.panelRegister.hidden = isLogin;

  dom.loginError.hidden = true;
  dom.registerError.hidden = true;
}

function switchDashboardTab(tabName) {
  if (tabName === 'admin' && !state.isAdmin) {
    tabName = 'draw';
  }
  state.activeTab = tabName;

  for (const btn of dom.navTabs) {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  }

  for (const [key, panel] of Object.entries(dom.panels)) {
    panel.hidden = key !== tabName;
  }

  if (window.innerWidth < 640 && window.scrollY > 80) {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }
}

function clearUserSubscriptions() {
  for (const key of ['participants', 'myWishes', 'myAssignment', 'recipientWishes']) {
    if (typeof unsubs[key] === 'function') {
      unsubs[key]();
      unsubs[key] = null;
    }
  }
}

function clearRecipientWishlistSubscription() {
  if (typeof unsubs.recipientWishes === 'function') {
    unsubs.recipientWishes();
    unsubs.recipientWishes = null;
  }
  state.recipientWishes = [];
  dom.recipientWishesGrid.textContent = '';
  dom.recipientWishesEmpty.hidden = true;
  dom.recipientWishesLoading.hidden = true;
}

// ============================================================================
// Renderizado de secciones
// ============================================================================

function renderAuthDrawStatus() {
  const isDrawn = state.drawState.status === 'drawn';
  dom.authDrawClosedBanner.hidden = !isDrawn;
  dom.registerName.disabled = isDrawn;
  dom.registerPin.disabled = isDrawn;
  dom.registerPinConfirm.disabled = isDrawn;
  dom.btnRegisterSubmit.disabled = isDrawn;

  if (isDrawn && !dom.panelRegister.hidden) {
    setAuthTab('login');
  }
}

function renderParticipantsList() {
  const count = state.participants.length;
  dom.navParticipantsBadge.textContent = String(count);
  dom.waitingParticipantCount.textContent = String(count);

  const isDrawn = state.drawState.status === 'drawn';
  dom.participantsDrawStatusPill.textContent = isDrawn
    ? 'Sorteo realizado'
    : 'Inscripciones abiertas';
  dom.participantsDrawStatusPill.className = isDrawn
    ? 'badge badge--red'
    : 'badge badge--green';

  dom.participantsList.textContent = '';
  const fragment = document.createDocumentFragment();

  for (const participant of state.participants) {
    const item = document.createElement('li');
    item.className = 'participant-card';

    const avatar = document.createElement('span');
    avatar.className = 'participant-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = (participant.name || '?').trim().charAt(0).toUpperCase();

    const info = document.createElement('div');
    info.className = 'participant-info';

    const nameRow = document.createElement('div');
    nameRow.className = 'participant-name-row';

    const nameEl = document.createElement('span');
    nameEl.className = 'participant-name';
    nameEl.textContent = participant.name;
    nameRow.appendChild(nameEl);

    if (state.user && participant.uid === state.user.uid) {
      const meBadge = document.createElement('span');
      meBadge.className = 'badge badge--red';
      meBadge.textContent = 'Tú';
      nameRow.appendChild(meBadge);
    }

    if (participant.uid === ADMIN_UID || participant.isAdmin) {
      const adminBadge = document.createElement('span');
      adminBadge.className = 'badge badge--gold';
      adminBadge.textContent = 'Admin';
      nameRow.appendChild(adminBadge);
    }

    info.appendChild(nameRow);
    item.append(avatar, info);
    fragment.appendChild(item);
  }

  dom.participantsList.appendChild(fragment);
}

function renderRecipientWishes(wishes) {
  state.recipientWishes = wishes;
  dom.recipientWishesLoading.hidden = true;
  dom.recipientWishesGrid.textContent = '';

  if (wishes.length === 0) {
    dom.recipientWishesEmpty.hidden = false;
    return;
  }

  dom.recipientWishesEmpty.hidden = true;
  const fragment = document.createDocumentFragment();
  for (const wish of wishes) {
    fragment.appendChild(buildWishCardElement(wish, { editable: false }));
  }
  dom.recipientWishesGrid.appendChild(fragment);
}

function ensureRecipientWishlistSubscription(receiverUid) {
  clearRecipientWishlistSubscription();
  if (!receiverUid) return;

  dom.recipientWishesLoading.hidden = false;
  unsubs.recipientWishes = subscribeWishes(
    receiverUid,
    (wishes) => {
      renderRecipientWishes(wishes);
    },
    () => {
      dom.recipientWishesLoading.hidden = true;
      showToast('No se pudo cargar la lista de deseos de tu amigo secreto.', 'error');
    }
  );
}

function renderDrawSection() {
  const isDrawn = state.drawState.status === 'drawn';

  if (!isDrawn || !state.myAssignment) {
    dom.drawWaitingBox.hidden = false;
    dom.drawResultBox.hidden = true;
    dom.giftBoxBtn.classList.remove('is-opening');
    state.isOpeningGift = false;
    clearRecipientWishlistSubscription();
    return;
  }

  dom.drawWaitingBox.hidden = true;
  dom.drawResultBox.hidden = false;

  const { receiverName, drawId, assignedAt } = state.myAssignment;
  dom.assignedRecipientName.textContent = receiverName;
  dom.recipientWishesHeading.textContent = `Lista de deseos de ${receiverName}`;
  const formattedDate = formatDateTime(assignedAt || state.drawState.drawnAt);
  dom.assignedDrawDate.textContent = formattedDate
    ? `Sorteo realizado el ${formattedDate}`
    : '¡Guarda el secreto hasta el día del intercambio!';

  const revealed = isGiftRevealedLocally(state.user?.uid, drawId);
  dom.giftUnopened.hidden = revealed;
  dom.giftRevealed.hidden = !revealed;
}

function triggerGiftReveal() {
  if (!state.myAssignment || state.isOpeningGift) return;

  const { drawId } = state.myAssignment;

  const completeReveal = () => {
    state.isOpeningGift = false;
    dom.giftBoxBtn.classList.remove('is-opening');
    markGiftRevealedLocally(state.user?.uid, drawId);
    dom.giftUnopened.hidden = true;
    dom.giftRevealed.hidden = false;
    dom.assignedRecipientName.setAttribute('tabindex', '-1');
    dom.assignedRecipientName.focus();
  };

  if (prefersReducedMotion()) {
    completeReveal();
    return;
  }

  state.isOpeningGift = true;
  dom.giftBoxBtn.classList.add('is-opening');
  window.setTimeout(completeReveal, 820);
}

function syncMyAssignmentSubscription() {
  if (typeof unsubs.myAssignment === 'function') {
    unsubs.myAssignment();
    unsubs.myAssignment = null;
  }

  state.myAssignment = null;
  clearRecipientWishlistSubscription();

  if (!state.user || !state.myProfile || state.drawState.status !== 'drawn') {
    renderDrawSection();
    return;
  }

  unsubs.myAssignment = subscribeMyAssignment(
    state.user.uid,
    (assignment) => {
      const previousReceiver = state.myAssignment?.receiverUid || '';
      state.myAssignment = assignment;
      renderDrawSection();

      if (assignment?.receiverUid) {
        if (assignment.receiverUid !== previousReceiver || !unsubs.recipientWishes) {
          ensureRecipientWishlistSubscription(assignment.receiverUid);
        }
      } else {
        clearRecipientWishlistSubscription();
      }
    },
    () => {
      showToast('No se pudo consultar tu asignación del sorteo.', 'error');
    }
  );
}

function syncUserEnrollmentView() {
  if (!state.user || !state.participantsLoaded) return;

  const profile = state.participants.find((p) => p.uid === state.user.uid) || null;
  const profileChanged = state.myProfile?.uid !== profile?.uid;
  state.myProfile = profile;

  if (!profile) {
    // Usuario autenticado pero eliminado de la lista antes del sorteo
    dom.headerUserName.textContent = 'Sin inscripción';
    dom.userHeaderControls.hidden = false;
    dom.headerAdminBadge.hidden = !state.isAdmin;

    const isOpen = state.drawState.status === 'open';
    if (isOpen) {
      dom.removedMessage.textContent =
        'Tu cuenta fue eliminada de la lista de participantes por el administrador antes del sorteo. Si deseas volver a participar, confirma tu nombre abajo.';
      dom.reenrollForm.hidden = false;
    } else {
      dom.removedMessage.textContent =
        'El sorteo ya se realizó y tu cuenta no se encuentra en la lista de participantes actuales.';
      dom.reenrollForm.hidden = true;
    }

    if (typeof unsubs.myWishes === 'function') {
      unsubs.myWishes();
      unsubs.myWishes = null;
    }
    wishlistCtrl.reset();
    syncMyAssignmentSubscription();
    showMainScreen('removed');
    return;
  }

  // Participante activo
  dom.userHeaderControls.hidden = false;
  dom.headerUserName.textContent = `Hola, ${profile.name}`;
  dom.headerAdminBadge.hidden = !state.isAdmin;
  dom.navAdmin.hidden = !state.isAdmin;

  if (profileChanged || !unsubs.myWishes) {
    if (typeof unsubs.myWishes === 'function') {
      unsubs.myWishes();
    }
    unsubs.myWishes = subscribeWishes(
      state.user.uid,
      (wishes) => wishlistCtrl.render(wishes),
      () => showToast('Error al sincronizar tu lista de deseos.', 'error')
    );
  }

  if (profileChanged) {
    syncMyAssignmentSubscription();
  }

  if (state.isAdmin) {
    adminCtrl.render({
      participants: state.participants,
      drawState: state.drawState
    });
  }

  showMainScreen('dashboard');
}

// ============================================================================
// Eventos de interfaz
// ============================================================================

function bindEvents() {
  // Pestañas de Login / Registro
  dom.tabLogin.addEventListener('click', () => setAuthTab('login'));
  dom.tabRegister.addEventListener('click', () => setAuthTab('register'));

  // Inicio de sesión
  dom.panelLogin.addEventListener('submit', async (event) => {
    event.preventDefault();
    dom.loginError.hidden = true;
    setButtonBusy(dom.btnLoginSubmit, true, 'Entrando…');

    try {
      await loginParticipant(dom.loginName.value, dom.loginPin.value);
      dom.panelLogin.reset();
      showToast('¡Bienvenido de vuelta!', 'success');
    } catch (error) {
      dom.loginError.textContent = error.message;
      dom.loginError.hidden = false;
    } finally {
      setButtonBusy(dom.btnLoginSubmit, false);
    }
  });

  // Registro
  dom.panelRegister.addEventListener('submit', async (event) => {
    event.preventDefault();
    dom.registerError.hidden = true;

    if (dom.registerPin.value.trim() !== dom.registerPinConfirm.value.trim()) {
      dom.registerError.textContent = 'Los PIN ingresados no coinciden.';
      dom.registerError.hidden = false;
      dom.registerPinConfirm.focus();
      return;
    }

    setButtonBusy(dom.btnRegisterSubmit, true, 'Registrando…');

    try {
      await registerParticipant(dom.registerName.value, dom.registerPin.value);
      dom.panelRegister.reset();
      showToast('¡Te has inscrito al intercambio navideño!', 'success');
    } catch (error) {
      dom.registerError.textContent = error.message;
      dom.registerError.hidden = false;
    } finally {
      setButtonBusy(dom.btnRegisterSubmit, false);
    }
  });

  // Reinscripción tras eliminación previa
  dom.reenrollForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!state.user) return;
    dom.reenrollError.hidden = true;
    setButtonBusy(dom.btnReenrollSubmit, true, 'Inscribiendo…');

    try {
      await reEnrollParticipant(state.user, dom.reenrollName.value);
      dom.reenrollForm.reset();
      showToast('¡Volviste a quedar inscrito en el intercambio!', 'success');
    } catch (error) {
      dom.reenrollError.textContent = error.message;
      dom.reenrollError.hidden = false;
    } finally {
      setButtonBusy(dom.btnReenrollSubmit, false);
    }
  });

  // Cerrar sesión
  dom.btnLogout.addEventListener('click', async () => {
    setButtonBusy(dom.btnLogout, true, 'Saliendo…');
    try {
      await logoutParticipant();
      showToast('Sesión cerrada correctamente.', 'info');
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      setButtonBusy(dom.btnLogout, false);
    }
  });

  // Navegación del panel principal + soporte de flechas de teclado
  for (const btn of dom.navTabs) {
    btn.addEventListener('click', () => {
      switchDashboardTab(btn.dataset.tab);
    });

    btn.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      const visibleTabs = dom.navTabs.filter((t) => !t.hidden);
      const currentIdx = visibleTabs.indexOf(btn);
      if (currentIdx === -1) return;
      event.preventDefault();
      const nextIdx =
        event.key === 'ArrowRight'
          ? (currentIdx + 1) % visibleTabs.length
          : (currentIdx - 1 + visibleTabs.length) % visibleTabs.length;
      const nextTab = visibleTabs[nextIdx];
      switchDashboardTab(nextTab.dataset.tab);
      nextTab.focus();
    });
  }

  dom.btnGoWishes.addEventListener('click', () => switchDashboardTab('wishes'));

  // Caja de regalo
  dom.giftBoxBtn.addEventListener('click', triggerGiftReveal);
  dom.btnOpenGiftText.addEventListener('click', triggerGiftReveal);
  dom.btnReplayGift.addEventListener('click', () => {
    if (!state.myAssignment) return;
    dom.giftRevealed.hidden = true;
    dom.giftUnopened.hidden = false;
    dom.giftBoxBtn.classList.remove('is-opening');
    dom.giftBoxBtn.focus();
  });
}

// ============================================================================
// Arranque principal
// ============================================================================

function bootstrap() {
  initSnowfall();
  bindEvents();

  const { ready } = initFirebase();
  if (!ready) {
    dom.appLoading.hidden = true;
    dom.configWarning.hidden = false;
    return;
  }

  // Suscripción global al estado del sorteo (meta/draw)
  unsubs.drawState = subscribeDrawState(
    (drawState) => {
      const prevStatus = state.drawState.status;
      const prevDrawId = state.drawState.drawId;
      state.drawState = drawState;

      renderAuthDrawStatus();
      renderParticipantsList();

      if (state.isAdmin) {
        adminCtrl.render({
          participants: state.participants,
          drawState: state.drawState
        });
      }

      if (prevStatus !== drawState.status || prevDrawId !== drawState.drawId) {
        syncMyAssignmentSubscription();
        if (state.user && !state.myProfile && state.participantsLoaded) {
          syncUserEnrollmentView();
        }
      }
    },
    () => {
      showToast('No se pudo sincronizar el estado del sorteo.', 'error');
    }
  );

  // Suscripción al estado de autenticación
  subscribeAuthState(async (user) => {
    clearUserSubscriptions();
    state.user = user;
    state.isAdmin = Boolean(user && isAdminUser(user.uid));
    state.participants = [];
    state.participantsLoaded = false;
    state.myProfile = null;
    state.myAssignment = null;

    if (!user) {
      dom.userHeaderControls.hidden = true;
      dom.navAdmin.hidden = true;
      wishlistCtrl.reset();
      switchDashboardTab('draw');
      renderAuthDrawStatus();
      showMainScreen('auth');
      return;
    }

    dom.appLoadingText.textContent = 'Cargando tu intercambio navideño…';
    showMainScreen('loading');

    // Si es Jafet (creado manualmente en Firebase Console), asegurar que también participa
    if (state.isAdmin) {
      try {
        await ensureAdminParticipantProfile(user);
      } catch (error) {
        console.error('Error al inscribir al administrador:', error);
        showToast(
          `No se pudo inscribir automáticamente la cuenta de administrador: ${error.message}`,
          'error'
        );
      }
    }

    unsubs.participants = subscribeParticipants(
      (participants) => {
        state.participants = participants;
        state.participantsLoaded = true;
        renderParticipantsList();
        syncUserEnrollmentView();
      },
      () => {
        showToast('Error al cargar la lista de participantes.', 'error');
      }
    );
  });
}

bootstrap();
