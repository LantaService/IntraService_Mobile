import {
  PHOTO_DOC_TYPES,
  resolvePortalBaseUrl,
  resolveTelemetryKey,
  savePortalBaseUrl,
  saveTelemetryKey
} from './constants.js';
import { ManagerApiClient } from './manager-portal.js';
import {
  TaskSaveValidator,
  extractExpectedSerialFromTicket,
  groupThousands
} from './formatters.js';
import {
  acceptPrivacyNotice,
  applyThemeToDocument,
  loadThemePrefs,
  renderLivePreviewStageInto,
  renderUnifiedSettingsModalHtml,
  saveThemePrefs
} from './privacyAndTheme.js';
import { StorageService } from './storage.js';
import { recognizeCounterInCropRect } from './cameraAndScan.js';
import { svgIcon } from './icons.js';

let lastFocusedBeforeModal = null;
let activeModalKeydownHandler = null;
let currentStackModalId = null;

function getStormModalStack() {
  if (typeof window !== 'undefined' && window.StormModalStack) return window.StormModalStack;
  if (typeof globalThis !== 'undefined' && globalThis.StormModalStack) return globalThis.StormModalStack;
  return null;
}

function modalStackIdFor(kind) {
  return `intra-modal-${String(kind || 'DIALOG').toUpperCase()}`;
}

function syncModalStackRegistration(state, kind, closeFn) {
  const stack = getStormModalStack();
  if (!stack) return;
  if (currentStackModalId && (!kind || modalStackIdFor(kind) !== currentStackModalId)) {
    // Only remove previous top if it's NOT intentionally preserved as a parent in modalBackStack
    const preserved = Array.isArray(state?.modalBackStack) &&
      state.modalBackStack.some((item) => modalStackIdFor(item?.kind) === currentStackModalId);
    if (!preserved) {
      stack.remove(currentStackModalId);
    }
    currentStackModalId = null;
  }
  if (!kind) return;
  const nextId = modalStackIdFor(kind);
  stack.push(nextId, () => {
    closeFn();
    return true;
  }, { kind });
  currentStackModalId = nextId;
}

function clearModalStackAll(state) {
  const stack = getStormModalStack();
  if (stack) {
    if (currentStackModalId) stack.remove(currentStackModalId);
    if (Array.isArray(state?.modalBackStack)) {
      state.modalBackStack.forEach((item) => {
        if (item?.kind) stack.remove(modalStackIdFor(item.kind));
      });
    }
  }
  currentStackModalId = null;
  if (state) state.modalBackStack = [];
}

export function openNestedModal(state, nextModal, renderModal) {
  if (!state) return;
  if (!Array.isArray(state.modalBackStack)) state.modalBackStack = [];
  if (state.modal) {
    const parentSnap = { ...state.modal };
    state.modalBackStack.push(parentSnap);
  }
  state.modal = nextModal;
  renderModal();
}

export function openLegalModal(state, legalKind, renderModal) {
  const kind = ['privacy', 'terms', 'cookies'].includes(legalKind) ? legalKind : 'privacy';
  const nextModal = { kind: 'LEGAL_MODAL', legalKind: kind };
  if (state?.modal && state.modal.kind !== 'LEGAL_MODAL') {
    openNestedModal(state, nextModal, renderModal);
    return;
  }
  state.modal = nextModal;
  renderModal();
}

function detachModalFocusTrap() {
  if (typeof document !== 'undefined' && activeModalKeydownHandler) {
    document.removeEventListener('keydown', activeModalKeydownHandler, true);
  }
  activeModalKeydownHandler = null;
}

function getFocusableElements(container) {
  if (!container) return [];
  const sel = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(container.querySelectorAll(sel)).filter((el) => {
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
    return true;
  });
}

function installModalFocusTrap(modalRoot, { allowBackdropClose = true, closeActiveModal }) {
  detachModalFocusTrap();
  const sheet = modalRoot.querySelector('.modal-sheet');
  const backdrop = modalRoot.querySelector('.modal-backdrop');
  if (!sheet) return;

  if (!sheet.hasAttribute('tabindex')) {
    sheet.setAttribute('tabindex', '-1');
  }

  activeModalKeydownHandler = (ev) => {
    if (ev.key !== 'Tab') return;
    const focusables = getFocusableElements(sheet);
    if (focusables.length === 0) {
      ev.preventDefault();
      sheet.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (ev.shiftKey) {
      if (active === first || !sheet.contains(active)) {
        ev.preventDefault();
        last.focus();
      }
    } else if (active === last || !sheet.contains(active)) {
      ev.preventDefault();
      first.focus();
    }
  };
  document.addEventListener('keydown', activeModalKeydownHandler, true);

  if (allowBackdropClose && backdrop) {
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) closeActiveModal();
    });
  }

  requestAnimationFrame(() => {
    if (!sheet.isConnected) return;
    const active = document.activeElement;
    if (!active || !sheet.contains(active)) {
      const focusables = getFocusableElements(sheet);
      if (focusables.length > 0) {
        try { focusables[0].focus({ preventScroll: true }); } catch (err) { console.debug('[modal:focus]', err); }
      } else {
        try { sheet.focus({ preventScroll: true }); } catch (err) { console.debug('[modal:focusSheet]', err); }
      }
    }
  });
}

export function closeActiveModalView({
  state,
  stopSerialScannerModal,
  renderModal
}) {
  const m = state.modal;
  if (!m) return;
  if (m.kind === 'SERIAL_SCANNER') {
    stopSerialScannerModal();
    return;
  }
  if (m.kind === 'PHOTO_REVIEW' && m.previewUrls) {
    Object.values(m.previewUrls).forEach((u) => { try { URL.revokeObjectURL(u); } catch (err) { console.debug('[modal:revoke]', err); } });
  }
  if (m.kind === 'IMAGE_PREVIEW' && m.ownedUrl && m.url) {
    try { URL.revokeObjectURL(m.url); } catch (err) { console.debug('[modal:revoke]', err); }
  }
  const stack = getStormModalStack();
  if (stack) {
    stack.remove(modalStackIdFor(m.kind));
  }
  currentStackModalId = null;

  if (Array.isArray(state.modalBackStack) && state.modalBackStack.length > 0) {
    state.modal = state.modalBackStack.pop();
    renderModal();
    return;
  }

  state.modal = null;
  renderModal();
}

export function renderModalView(ctx) {
  const {
    state,
    modalRoot,
    repo,
    managerPortal,
    esc,
    isIosDevice,
    getNotifPermState,
    render,
    renderModal,
    closeActiveModal,
    showToast,
    performIntermediateTransition,
    triggerPhotoInput,
    confirmPhotoReviewModal,
    openSerialCameraScanner,
    stopSerialScannerModal,
    captureFrameAndOcrSerial,
    updateSerialWithTicketCheck,
    requestNotificationPermissionSync,
    processWebNotificationsForTickets,
    playAlertTone,
    checkForAppUpdates
  } = ctx;

  const m = state.modal;
  if (!m) {
    detachModalFocusTrap();
    clearModalStackAll(state);
    modalRoot.innerHTML = '';
    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function' && lastFocusedBeforeModal.isConnected) {
      try { lastFocusedBeforeModal.focus(); } catch (err) { console.debug('[modal:restoreFocus]', err); }
    }
    lastFocusedBeforeModal = null;
    return;
  }
  if (!lastFocusedBeforeModal && typeof document !== 'undefined' && document.activeElement && !modalRoot.contains(document.activeElement)) {
    lastFocusedBeforeModal = document.activeElement;
  }

  syncModalStackRegistration(state, m.kind, closeActiveModal);

  if (m.kind === 'SETTINGS' || m.kind === 'THEME_SETTINGS' || m.kind === 'PRIVACY_POLICY' || m.kind === 'VPS_CONFIG') {
    const activeSection = m.section ||
      (m.kind === 'PRIVACY_POLICY' ? 'privacy' : (m.kind === 'VPS_CONFIG' ? 'vps' : 'appearance'));
    m.section = activeSection;

    modalRoot.innerHTML = renderUnifiedSettingsModalHtml(esc, {
      activeSection,
      swUpdateWaiting: Boolean(state.swUpdateWaiting)
    });

    const previewHost = modalRoot.querySelector('#pwa-live-preview-stage');
    const buildPreviewPrefs = (overrideKind, overrideVal) => {
      const cur = loadThemePrefs();
      const next = { ...cur };
      if (overrideKind === 'theme') next.theme = overrideVal;
      else if (overrideKind === 'accent') {
        const accMeta = {
          violet: '#8b5cf6', cyan: '#06b6d4', blue: '#3b82f6', indigo: '#6366f1',
          teal: '#14b8a6', emerald: '#10b981', lime: '#84cc16', amber: '#f59e0b',
          orange: '#f97316', crimson: '#ef4444', rose: '#f43f5e', pink: '#ec4899',
          platinum: '#e2e8f0'
        };
        if (accMeta[overrideVal]) next.accent = accMeta[overrideVal];
      } else if (overrideKind === 'struct') next.struct = overrideVal;
      else if (overrideKind === 'pack') next.iconPack = overrideVal;
      else if (overrideKind === 'font') next.font = overrideVal;
      else if (overrideKind === 'scale') next.scale = overrideVal;
      else if (overrideKind === 'lang') next.lang = overrideVal;
      return next;
    };

    if (previewHost) {
      renderLivePreviewStageInto(previewHost, loadThemePrefs(), { isPreview: false });
      modalRoot.querySelectorAll('[data-preview-kind]').forEach((el) => {
        const onPreview = () => {
          const kind = el.getAttribute('data-preview-kind');
          const val = el.getAttribute('data-preview-val');
          const label = el.getAttribute('data-preview-label') || '';
          renderLivePreviewStageInto(previewHost, buildPreviewPrefs(kind, val), {
            isPreview: true,
            previewLabel: label
          });
        };
        const onReset = () => {
          renderLivePreviewStageInto(previewHost, loadThemePrefs(), { isPreview: false });
        };
        el.addEventListener('pointerenter', onPreview);
        el.addEventListener('focusin', onPreview);
        el.addEventListener('pointerleave', onReset);
        el.addEventListener('focusout', onReset);
      });
    }

    const applyPatchAndRefresh = (patch) => {
      const next = { ...loadThemePrefs(), ...patch };
      saveThemePrefs(next);
      applyThemeToDocument(next);
      render();
      renderModal();
    };

    const finishSettings = () => {
      if (activeSection === 'privacy') acceptPrivacyNotice();
      closeActiveModal();
    };
    modalRoot.querySelector('#close-settings-modal').onclick = finishSettings;
    modalRoot.querySelector('#close-settings-done-btn').onclick = finishSettings;

    modalRoot.querySelectorAll('[data-settings-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        m.kind = 'SETTINGS';
        m.section = btn.dataset.settingsTab;
        renderModal();
      });
    });

    modalRoot.querySelectorAll('[data-pick-theme]').forEach((btn) => {
      btn.addEventListener('click', () => applyPatchAndRefresh({ theme: btn.dataset.pickTheme }));
    });
    modalRoot.querySelectorAll('[data-pick-accent]').forEach((btn) => {
      btn.addEventListener('click', () => applyPatchAndRefresh({ accent: btn.dataset.pickAccent }));
    });
    modalRoot.querySelectorAll('[data-pick-struct]').forEach((btn) => {
      btn.addEventListener('click', () => applyPatchAndRefresh({ struct: btn.dataset.pickStruct }));
    });
    modalRoot.querySelectorAll('[data-pick-icon-pack]').forEach((btn) => {
      btn.addEventListener('click', () => applyPatchAndRefresh({ iconPack: btn.dataset.pickIconPack }));
    });
    modalRoot.querySelectorAll('[data-pick-font]').forEach((btn) => {
      btn.addEventListener('click', () => applyPatchAndRefresh({ font: btn.dataset.pickFont }));
    });
    modalRoot.querySelectorAll('[data-pick-scale]').forEach((btn) => {
      btn.addEventListener('click', () => applyPatchAndRefresh({ scale: btn.dataset.pickScale }));
    });
    modalRoot.querySelectorAll('[data-pick-lang]').forEach((btn) => {
      btn.addEventListener('click', () => applyPatchAndRefresh({ lang: btn.dataset.pickLang }));
    });

    const scaleSlider = modalRoot.querySelector('#pwa-scale-slider');
    const scaleReadout = modalRoot.querySelector('#pwa-scale-readout');
    if (scaleSlider) {
      scaleSlider.addEventListener('input', () => {
        const val = scaleSlider.value;
        if (scaleReadout) scaleReadout.textContent = `${Math.round(parseFloat(val) * 100)}%`;
        if (previewHost) {
          renderLivePreviewStageInto(previewHost, buildPreviewPrefs('scale', val), {
            isPreview: true,
            previewLabel: `${Math.round(parseFloat(val) * 100)}%`
          });
        }
      });
      scaleSlider.addEventListener('change', () => applyPatchAndRefresh({ scale: scaleSlider.value }));
    }

    modalRoot.querySelector('#clear-vps-btn')?.addEventListener('click', () => {
      savePortalBaseUrl('');
      saveTelemetryKey('');
      closeActiveModal();
      render();
      showToast('Адрес сервера сброшен');
    });

    modalRoot.querySelector('#save-vps-btn')?.addEventListener('click', async () => {
      const urlVal = modalRoot.querySelector('#vps-url-input')?.value.trim() || '';
      const keyVal = modalRoot.querySelector('#vps-key-input')?.value.trim() || '';
      const statusEl = modalRoot.querySelector('#vps-status-msg');
      if (!urlVal) {
        savePortalBaseUrl('');
        saveTelemetryKey('');
        closeActiveModal();
        render();
        return;
      }
      if (statusEl) {
        statusEl.textContent = 'Проверка подключения к серверу...';
        statusEl.style.color = 'var(--text-secondary)';
      }
      try {
        await ManagerApiClient.checkConfig(urlVal);
        savePortalBaseUrl(urlVal);
        saveTelemetryKey(keyVal);
        closeActiveModal();
        render();
        showToast('Сервер подключен и сохранен', 'success');
      } catch (err) {
        savePortalBaseUrl(urlVal);
        saveTelemetryKey(keyVal);
        if (statusEl) {
          statusEl.textContent = `Адрес сохранен, но сервер пока недоступен: ${err?.message || 'ошибка сети'}`;
          statusEl.style.color = 'var(--amber)';
        }
        render();
      }
    });

    modalRoot.querySelector('#check-sw-update-btn')?.addEventListener('click', () => {
      if (typeof checkForAppUpdates === 'function') {
        checkForAppUpdates();
      }
    });

    const openHotkeysFromSettings = () => {
      openNestedModal(state, { kind: 'HOTKEY_MAP', returnToSettingsSection: activeSection }, renderModal);
    };
    const openLegalFromSettings = () => {
      openNestedModal(state, { kind: 'LEGAL_MODAL', legalKind: activeSection === 'privacy' ? 'privacy' : 'terms' }, renderModal);
    };
    modalRoot.querySelector('#open-hotkeys-from-settings-btn')?.addEventListener('click', openHotkeysFromSettings);
    modalRoot.querySelector('#open-hotkeys-about-btn')?.addEventListener('click', openHotkeysFromSettings);
    modalRoot.querySelector('#open-legal-from-settings-btn')?.addEventListener('click', openLegalFromSettings);
    modalRoot.querySelector('#open-legal-about-btn')?.addEventListener('click', openLegalFromSettings);
    modalRoot.querySelector('#open-legal-footer-settings-btn')?.addEventListener('click', openLegalFromSettings);

    installModalFocusTrap(modalRoot, { allowBackdropClose: true, closeActiveModal });
    return;
  }

  if (m.kind === 'LEGAL_MODAL') {
    const lk = ['privacy', 'terms', 'cookies'].includes(m.legalKind) ? m.legalKind : 'privacy';
    const titles = {
      privacy: 'Политика конфиденциальности STORM TEAM',
      terms: 'Условия использования STORM TEAM',
      cookies: 'Настройки файлов Cookie и локального хранилища'
    };
    const bodies = {
      privacy: 'Приложение IntraService Mobile обрабатывает учетные данные сотрудника, координаты геолокации и фотоотчеты исключительно для работы с корпоративными заявками. Настройки оформления (тема, акцент, структура, шрифт, масштаб, язык, комплект иконок) сохраняются локально в браузере (localStorage и cookie) и не передаются третьим лицам.',
      terms: 'Интерфейс, графика, дизайн-система STORM PRISM 5.0.0 и исходные модули разработаны STORM TEAM. Все права защищены. Копирование оформления без письменного разрешения правообладателя запрещено.',
      cookies: 'Мы используем обязательные локальные ключи (localStorage и cookie сроком на 1 год с атрибутом SameSite=Lax) для сохранения выбранной темы оформления, комплекта иконок, языка и вашего согласия.'
    };
    const cookieConsentApi = typeof window !== 'undefined' ? window.StormCookieConsent : null;
    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="storm-legal-modal">
        <div class="modal-sheet modal-sheet-wide storm-legal-sheet" role="dialog" aria-modal="true" aria-labelledby="legal-modal-title">
          <div class="modal-head-row">
            <strong id="legal-modal-title" style="font-size:17px;display:inline-flex;align-items:center;gap:8px;">
              ${svgIcon('factCheck', 18)} ${esc(titles[lk])}
            </strong>
            <button type="button" class="icon-btn-close" id="close-legal-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
          </div>
          <div class="hyp-option-grid cols-3" role="tablist" aria-label="Правовые разделы">
            <button type="button" class="hyp-option-btn ${lk === 'privacy' ? 'active' : ''}" data-legal-tab="privacy"><span>Конфиденциальность</span></button>
            <button type="button" class="hyp-option-btn ${lk === 'terms' ? 'active' : ''}" data-legal-tab="terms"><span>Условия</span></button>
            <button type="button" class="hyp-option-btn ${lk === 'cookies' ? 'active' : ''}" data-legal-tab="cookies"><span>Cookies</span></button>
          </div>
          <div class="settings-scroll-body">
            <p style="margin:0;font-size:13px;line-height:1.55;color:var(--text-primary);">${esc(bodies[lk])}</p>
            ${lk === 'cookies' ? `
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
                <button type="button" class="btn btn-outline-neutral btn-sm" id="legal-cookie-essential-btn">Только необходимые</button>
                <button type="button" class="btn btn-primary btn-sm" id="legal-cookie-accept-btn">Принять все</button>
              </div>
            ` : ''}
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;align-items:center;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" id="close-legal-done-btn">Закрыть</button>
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#close-legal-modal').onclick =
      modalRoot.querySelector('#close-legal-done-btn').onclick = closeActiveModal;
    modalRoot.querySelectorAll('[data-legal-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        m.legalKind = btn.getAttribute('data-legal-tab');
        renderModal();
      });
    });
    modalRoot.querySelector('#legal-cookie-essential-btn')?.addEventListener('click', () => {
      try { cookieConsentApi?.saveConsent?.('essential'); } catch (err) { console.debug('[modal:cookie]', err); }
      try {
        if (typeof window !== 'undefined' && typeof window.__stormCloseCookieBanner === 'function') {
          window.__stormCloseCookieBanner();
        }
        getStormModalStack()?.remove?.('cookie-banner');
      } catch (err) { console.debug('[modal:cookieClose]', err); }
      showToast('Сохранен выбор: только необходимые cookie', 'success');
      closeActiveModal();
    });
    modalRoot.querySelector('#legal-cookie-accept-btn')?.addEventListener('click', () => {
      try { cookieConsentApi?.saveConsent?.('all'); } catch (err) { console.debug('[modal:cookie]', err); }
      try {
        if (typeof window !== 'undefined' && typeof window.__stormCloseCookieBanner === 'function') {
          window.__stormCloseCookieBanner();
        }
        getStormModalStack()?.remove?.('cookie-banner');
      } catch (err) { console.debug('[modal:cookieClose]', err); }
      showToast('Сохранено согласие на все cookie', 'success');
      closeActiveModal();
    });
    installModalFocusTrap(modalRoot, { allowBackdropClose: true, closeActiveModal });
    return;
  }

  if (m.kind === 'LOGOUT_CONFIRM') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="logout-modal-title">
          <div class="modal-head-row">
            <strong id="logout-modal-title" style="font-size:17px;">Выйти из аккаунта?</strong>
            <button type="button" class="icon-btn-close" id="close-logout-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
          </div>
          <div style="font-size:14px;color:var(--text-secondary);">Текущая сессия будет завершена.</div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline-neutral" id="cancel-logout-btn">Отмена</button>
            <button type="button" class="btn btn-amber" id="confirm-logout-btn">Выйти</button>
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#close-logout-modal').onclick =
      modalRoot.querySelector('#cancel-logout-btn').onclick = closeActiveModal;
    modalRoot.querySelector('#confirm-logout-btn').onclick = () => {
      state.modal = null;
      renderModal();
      managerPortal.destroy();
      repo.logoutImmediate();
      state.passwordInput = '';
      state.screen = 'LOGIN';
      render();
    };
    installModalFocusTrap(modalRoot, { allowBackdropClose: true, closeActiveModal });
    return;
  }

  if (m.kind === 'TRANSITION_CONFIRM') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="tr-modal-title">
          <div class="modal-head-row">
            <strong id="tr-modal-title" style="font-size:17px;">Сменить этап заявки?</strong>
            <button type="button" class="icon-btn-close" id="close-tr-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
          </div>
          <div style="font-size:14px;color:var(--text-secondary);">
            Перевести заявку в статус <strong>«${esc(m.statusName)}»</strong>, чтобы затем открыть статус «Починил»?
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline-neutral" id="cancel-tr-btn">Отмена</button>
            <button type="button" class="btn btn-primary" id="confirm-tr-btn">Перевести</button>
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#close-tr-modal').onclick =
      modalRoot.querySelector('#cancel-tr-btn').onclick = closeActiveModal;
    modalRoot.querySelector('#confirm-tr-btn').onclick = () => {
      const { statusId, statusName } = m;
      state.modal = null;
      renderModal();
      performIntermediateTransition(statusId, statusName);
    };
    installModalFocusTrap(modalRoot, { allowBackdropClose: true, closeActiveModal });
    return;
  }

  if (m.kind === 'CHOOSE_DOC_BEFORE_CAPTURE') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="choose-doc-modal-title">
          <div class="modal-head-row">
            <strong id="choose-doc-modal-title" style="font-size:17px;">Тип документа</strong>
            <button type="button" class="icon-btn-close" id="close-choose-doc-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
          </div>
          <div style="font-size:13px;color:var(--text-secondary);">Выберите категорию перед съёмкой или выбором фото:</div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${Object.values(PHOTO_DOC_TYPES).map((meta) => `
              <button type="button" class="btn btn-outline-neutral" style="justify-content:space-between;" data-pick-doc-before="${meta.key}">
                <span><strong>${esc(meta.shortTitle)}</strong> - ${esc(meta.fullTitle)}</span>
                ${meta.isRequired ? '<span class="pill pill-amber">Обязательно</span>' : ''}
              </button>
            `).join('')}
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#close-choose-doc-modal').onclick = closeActiveModal;
    modalRoot.querySelectorAll('[data-pick-doc-before]').forEach((b) => {
      b.onclick = () => {
        const docKey = b.dataset.pickDocBefore;
        const preferCamera = m.preferCamera;
        state.modal = null;
        renderModal();
        triggerPhotoInput({ preferCamera, preselectedType: docKey });
      };
    });
    installModalFocusTrap(modalRoot, { allowBackdropClose: true, closeActiveModal });
    return;
  }

  if (m.kind === 'PHOTO_REVIEW') {
    const imgUrl = m.previewUrls[m.selectedVariant];
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="photo-review-title">
          <div class="modal-head-row">
            <strong id="photo-review-title" style="font-size:17px;">Проверка скана и выбор формата</strong>
            <button type="button" class="icon-btn-close" id="modal-cancel-photo" aria-label="Закрыть">${svgIcon('close', 20)}</button>
          </div>
          <img src="${esc(imgUrl)}" alt="Предпросмотр" style="width:100%;max-height:38dvh;object-fit:contain;border-radius:8px;background:#0F172A;">
          <div class="hyp-option-grid cols-3" data-option-group="scan-variant">
            <button type="button" class="hyp-option-btn ${m.selectedVariant === 'SCAN_BW' ? 'active' : ''}" data-variant="SCAN_BW">Чёрно-белый скан</button>
            <button type="button" class="hyp-option-btn ${m.selectedVariant === 'COLOR' ? 'active' : ''}" data-variant="COLOR">Цвет</button>
            <button type="button" class="hyp-option-btn ${m.selectedVariant === 'ORIGINAL' ? 'active' : ''}" data-variant="ORIGINAL">Оригинал</button>
          </div>
          <div class="hv-field-label" style="margin-top:4px;">Тип документа:</div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${Object.values(PHOTO_DOC_TYPES).map((meta) => `
              <button type="button" class="btn btn-sm ${m.selectedDocType === meta.key ? 'btn-emerald' : 'btn-outline-neutral'}"
                style="justify-content:space-between;" data-choose-doctype="${meta.key}">
                <span>${esc(meta.shortTitle)} - ${esc(meta.fullTitle)}</span>
                <span>${m.selectedDocType === meta.key ? svgIcon('checkCircle', 16) : ''}</span>
              </button>
            `).join('')}
          </div>
          <button type="button" class="btn btn-primary btn-full" id="modal-confirm-photo" ${!m.selectedDocType ? 'disabled' : ''}>
            Прикрепить документ
          </button>
        </div>
      </div>
    `;
    modalRoot.querySelector('#modal-cancel-photo').onclick = closeActiveModal;
    modalRoot.querySelectorAll('[data-variant]').forEach((b) => {
      b.onclick = () => { m.selectedVariant = b.dataset.variant; renderModal(); };
    });
    modalRoot.querySelectorAll('[data-choose-doctype]').forEach((b) => {
      b.onclick = () => { m.selectedDocType = b.dataset.chooseDoctype; renderModal(); };
    });
    modalRoot.querySelector('#modal-confirm-photo').onclick = confirmPhotoReviewModal;
    installModalFocusTrap(modalRoot, { allowBackdropClose: false, closeActiveModal });
    return;
  }

  if (m.kind === 'COUNTER_MANUAL') {
    const isColor = Boolean(m.isColor);
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="counter-modal-title">
          <div class="modal-head-row">
            <strong id="counter-modal-title" style="font-size:17px;">${isColor ? 'Цветной счётчик копий' : 'Счётчик копий (АВР)'}</strong>
            <button type="button" class="icon-btn-close" id="close-counter-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
          </div>
          ${m.hint ? `<div class="banner banner-warn">${esc(m.hint)}</div>` : ''}
          <div class="input-box">
            <input id="manual-counter-input" type="text" inputmode="numeric" placeholder="${isColor ? 'Например: 42150' : 'Например: 2320'}" value="${esc(m.value)}">
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline-neutral" id="cancel-counter-btn">Отмена</button>
            <button type="button" class="btn btn-primary" id="save-counter-btn">Сохранить</button>
          </div>
        </div>
      </div>
    `;
    const inputEl = modalRoot.querySelector('#manual-counter-input');
    inputEl.focus();
    modalRoot.querySelector('#close-counter-modal').onclick =
      modalRoot.querySelector('#cancel-counter-btn').onclick = closeActiveModal;
    modalRoot.querySelector('#save-counter-btn').onclick = () => {
      const clean = TaskSaveValidator.normalizeCounterDigits(inputEl.value);
      if (isColor) {
        state.colorCounterEditedByUser = true;
        state.colorCounterValue = clean;
        if (clean) state.showColorCounter = true;
      } else {
        state.counterEditedByUser = true;
        state.counterValue = clean;
        state.counterSourceLabel = clean ? 'MANUAL' : '';
      }
      state.modal = null;
      renderModal();
      render();
    };
    installModalFocusTrap(modalRoot, { allowBackdropClose: true, closeActiveModal });
    return;
  }

  if (m.kind === 'COUNTER_CROP') {
    const r = m.rect;
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="crop-modal-title">
          <div class="modal-head-row">
            <strong id="crop-modal-title" style="font-size:17px;">Область счётчика на АВР</strong>
            <button type="button" class="icon-btn-close" id="close-crop-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
          </div>
          <div style="font-size:13px;color:var(--text-secondary);">Проведите пальцем по фото АВР, чтобы выделить рамкой поле со счётчиком копий.</div>
          <div class="crop-stage" id="crop-stage">
            <div class="crop-stage-inner" id="crop-stage-inner">
              <img src="${esc(m.photoUrl)}" alt="АВР">
              <div class="crop-rect" style="left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%;"></div>
            </div>
          </div>
          <label class="hyp-switch-card no-access-row" for="remember-crop-tpl-chk">
            <input type="checkbox" id="remember-crop-tpl-chk" ${m.rememberTemplate ? 'checked' : ''}>
            <span style="font-size:13px;color:var(--text-primary);font-weight:600;">Запомнить шаблон АВР для следующих заявок</span>
          </label>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="btn btn-outline-neutral" id="cancel-crop-btn">Отмена</button>
            <button type="button" class="btn btn-primary" id="apply-crop-btn" ${m.recognizing ? 'disabled' : ''}>
              ${m.recognizing ? 'Распознавание...' : 'Распознать цифры'}
            </button>
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#remember-crop-tpl-chk')?.addEventListener('change', (e) => {
      m.rememberTemplate = e.target.checked;
    });
    const stageInner = modalRoot.querySelector('#crop-stage-inner');
    const rectEl = stageInner.querySelector('.crop-rect');
    let dragStart = null;
    const toNorm = (clientX, clientY) => {
      const box = stageInner.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(1, (clientX - box.left) / Math.max(1, box.width))),
        y: Math.max(0, Math.min(1, (clientY - box.top) / Math.max(1, box.height)))
      };
    };
    stageInner.onpointerdown = (ev) => {
      dragStart = toNorm(ev.clientX, ev.clientY);
      try { stageInner.setPointerCapture(ev.pointerId); } catch (err) { console.debug('[modal:capture]', err); }
    };
    stageInner.onpointermove = (ev) => {
      if (!dragStart) return;
      const cur = toNorm(ev.clientX, ev.clientY);
      const x = Math.min(dragStart.x, cur.x);
      const y = Math.min(dragStart.y, cur.y);
      const w = Math.max(0.06, Math.abs(cur.x - dragStart.x));
      const h = Math.max(0.04, Math.abs(cur.y - dragStart.y));
      m.rect = { x, y, w: Math.min(1 - x, w), h: Math.min(1 - y, h) };
      rectEl.style.left = `${m.rect.x * 100}%`;
      rectEl.style.top = `${m.rect.y * 100}%`;
      rectEl.style.width = `${m.rect.w * 100}%`;
      rectEl.style.height = `${m.rect.h * 100}%`;
    };
    const onUp = () => { dragStart = null; };
    stageInner.onpointerup = onUp;
    stageInner.onpointercancel = onUp;

    modalRoot.querySelector('#close-crop-modal').onclick =
      modalRoot.querySelector('#cancel-crop-btn').onclick = closeActiveModal;
    modalRoot.querySelector('#apply-crop-btn').onclick = async () => {
      if (m.rememberTemplate) {
        StorageService.saveAvrCropRoiTemplate(m.rect);
      }
      m.recognizing = true;
      renderModal();
      const recognized = await recognizeCounterInCropRect(m.photoBlob, m.rect);
      m.recognizing = false;
      if (recognized) {
        state.counterEditedByUser = true;
        state.counterValue = TaskSaveValidator.normalizeCounterDigits(recognized);
        state.counterSourceLabel = 'CROP';
        state.ocrAttemptedNoCounter = false;
        state.lastManualCrop = { rect: { ...m.rect }, docType: m.docType || 'AVR' };
        state.modal = null;
        renderModal();
        render();
        showToast(`Распознано: ${groupThousands(state.counterValue)}`, 'success');
      } else {
        renderModal();
        showToast('Цифры в области не распознаны - уточните рамку или введите вручную', 'error');
      }
    };
    installModalFocusTrap(modalRoot, { allowBackdropClose: false, closeActiveModal });
    return;
  }

  if (m.kind === 'SERIAL_MANUAL') {
    const expectedFromTicket = extractExpectedSerialFromTicket(state.detail?.name || '', state.detail?.description || '');
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="sn-modal-title">
          <div class="modal-head-row">
            <strong id="sn-modal-title" style="font-size:17px;">Серийный номер (S/N)</strong>
            <button type="button" class="icon-btn-close" id="close-sn-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
          </div>
          <div style="font-size:12px;color:var(--text-secondary);">Буквы O автоматически заменяются на цифру 0.</div>
          <div class="input-box">
            <input id="manual-sn-input" type="text" autocapitalize="characters" placeholder="Например: CNG9D4V0G3" value="${esc(m.value)}">
          </div>
          ${expectedFromTicket ? `
            <button type="button" class="btn btn-soft btn-sm btn-full" id="fill-sn-from-ticket-btn">
              Подставить из заявки: ${esc(expectedFromTicket)}
            </button>
          ` : ''}
          <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
            ${m.value ? `<button type="button" class="btn btn-soft-danger btn-sm" id="clear-sn-btn">Очистить</button>` : ''}
            <button type="button" class="btn btn-soft btn-sm" id="open-sn-scanner-from-manual">${svgIcon('qrScanner', 16)} Сканер</button>
            <button type="button" class="btn btn-primary btn-sm" id="save-sn-btn">Применить</button>
          </div>
        </div>
      </div>
    `;
    const inputEl = modalRoot.querySelector('#manual-sn-input');
    inputEl.focus();
    modalRoot.querySelector('#close-sn-modal').onclick = closeActiveModal;
    modalRoot.querySelector('#fill-sn-from-ticket-btn')?.addEventListener('click', () => {
      inputEl.value = expectedFromTicket;
    });
    modalRoot.querySelector('#clear-sn-btn')?.addEventListener('click', () => {
      state.serialEditedByUser = true;
      updateSerialWithTicketCheck('', '');
      state.modal = null;
      renderModal();
      render();
    });
    modalRoot.querySelector('#open-sn-scanner-from-manual').onclick = openSerialCameraScanner;
    modalRoot.querySelector('#save-sn-btn').onclick = () => {
      state.serialEditedByUser = true;
      updateSerialWithTicketCheck(inputEl.value, 'MANUAL');
      state.modal = null;
      renderModal();
      render();
    };
    installModalFocusTrap(modalRoot, { allowBackdropClose: true, closeActiveModal });
    return;
  }

  if (m.kind === 'SERIAL_SCANNER') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="scan-modal-title">
          <div class="modal-head-row">
            <strong id="scan-modal-title" style="font-size:17px;">Сканировать серийный номер</strong>
            <button type="button" class="icon-btn-close" id="close-scan-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
          </div>
          <div class="camera-video-wrap">
            <video id="serial-scan-video" playsinline muted></video>
            <div class="scanner-reticle"></div>
          </div>
          <div class="banner banner-sky">${esc(m.statusText)}</div>
          ${m.foundSerial ? `
            <div class="banner banner-emerald">
              <strong>Найден S/N: ${esc(m.foundSerial)}</strong>
            </div>
          ` : ''}
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline-neutral btn-sm" id="scan-ocr-frame-btn" ${m.ocrBusy ? 'disabled' : ''}>
              ${m.ocrBusy ? 'Распознавание...' : 'Считать текст S/N с кадра'}
            </button>
            <button type="button" class="btn btn-primary btn-sm" style="flex:1;" id="use-found-sn-btn" ${!m.foundSerial ? 'disabled' : ''}>
              Использовать S/N
            </button>
          </div>
        </div>
      </div>
    `;
    const videoEl = modalRoot.querySelector('#serial-scan-video');
    if (m.stream && videoEl && videoEl.srcObject !== m.stream) {
      videoEl.srcObject = m.stream;
      videoEl.play().catch(() => {});
    }
    modalRoot.querySelector('#close-scan-modal').onclick = stopSerialScannerModal;
    modalRoot.querySelector('#scan-ocr-frame-btn').onclick = captureFrameAndOcrSerial;
    modalRoot.querySelector('#use-found-sn-btn').onclick = () => {
      if (m.foundSerial) {
        state.serialEditedByUser = true;
        updateSerialWithTicketCheck(m.foundSerial, 'SCANNER');
      }
      stopSerialScannerModal();
      render();
    };
    installModalFocusTrap(modalRoot, { allowBackdropClose: false, closeActiveModal });
    return;
  }

  if (m.kind === 'WAREHOUSE_PICKER') {
    const renderWhItems = (searchText) => {
      const q = String(searchText || '').trim().toLowerCase();
      const filtered = !q ? m.options : m.options.filter((o) => o.name.toLowerCase().includes(q));
      if (filtered.length === 0) {
        return '<div style="padding:18px;text-align:center;color:var(--text-secondary);font-size:13px;">Совпадений не найдено</div>';
      }
      return filtered.map((opt) => {
        const sel = state.selectedWarehouseOption?.id === opt.id;
        return `
          <button type="button" class="warehouse-opt-btn ${sel ? 'selected' : ''}" data-pick-wh="${opt.id}">
            <span style="flex:1;text-align:left;">${esc(opt.name)}</span>
            ${sel ? svgIcon('checkCircle', 18) : ''}
          </button>
        `;
      }).join('');
    };
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="wh-modal-title">
          <div class="modal-head-row">
            <strong id="wh-modal-title" style="font-size:17px;">${esc(m.title)}</strong>
            <button type="button" class="icon-btn-close" id="close-wh-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
          </div>
          <div class="input-box">
            <span class="input-ico">${svgIcon('search', 18)}</span>
            <input id="wh-search-input" type="text" placeholder="Поиск склада..." value="${esc(m.search || '')}">
          </div>
          <div class="warehouse-picker-list">${renderWhItems(m.search)}</div>
        </div>
      </div>
    `;
    const searchEl = modalRoot.querySelector('#wh-search-input');
    const listEl = modalRoot.querySelector('.warehouse-picker-list');
    searchEl.focus();
    searchEl.addEventListener('input', (e) => {
      m.search = e.target.value;
      if (listEl) listEl.innerHTML = renderWhItems(m.search);
    });
    modalRoot.querySelector('#close-wh-modal').onclick = closeActiveModal;
    listEl?.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-pick-wh]');
      if (!btn) return;
      const pickedId = Number(btn.dataset.pickWh);
      const opt = m.options.find((o) => o.id === pickedId);
      if (opt) {
        state.selectedWarehouseOption = opt;
        state.warehouseAutoSelected = false;
        state.warehouseManualOverride = true;
      }
      state.modal = null;
      renderModal();
      render();
    });
    installModalFocusTrap(modalRoot, { allowBackdropClose: true, closeActiveModal });
    return;
  }

  if (m.kind === 'NOTIF_FIRST_PROMPT') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="notif-first-title">
          <strong id="notif-first-title" style="font-size:18px;">Уведомления о заявках и сроках</strong>
          <p style="font-size:14px;color:var(--text-secondary);line-height:1.45;">
            Разрешите системные уведомления, чтобы сразу получать сигнал о новых заявках и предупреждение за 1 час до истечения срока.
          </p>
          <div style="display:flex;gap:10px;">
            <button type="button" class="btn btn-outline" style="flex:1;" id="notif-prompt-later">Позже</button>
            <button type="button" class="btn btn-primary" style="flex:1.4;" id="notif-prompt-allow">Включить уведомления</button>
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#notif-prompt-later').onclick = () => {
      try { localStorage.setItem('intra_pwa_notif_prompt_seen', '1'); } catch (err) { console.debug('[modal:ls]', err); }
      closeActiveModal();
    };
    const allowBtn = modalRoot.querySelector('#notif-prompt-allow');
    allowBtn.onclick = () => {
      allowBtn.disabled = true;
      allowBtn.textContent = 'Запрос...';
      requestNotificationPermissionSync(true);
    };
    installModalFocusTrap(modalRoot, { allowBackdropClose: true, closeActiveModal });
    return;
  }

  if (m.kind === 'NOTIF_RESET_HELP') {
    const ios = isIosDevice();
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="notif-reset-title">
          <div class="modal-head-row">
            <strong id="notif-reset-title" style="font-size:17px;">Сброс блокировки уведомлений</strong>
            <button type="button" class="icon-btn-close" id="close-notif-help" aria-label="Закрыть">${svgIcon('close', 20)}</button>
          </div>
          <p style="font-size:13px;color:var(--text-secondary);line-height:1.45;">
            Браузер ранее запретил уведомления для этого сайта - политикой браузеров сайт не может сам сбросить запрет. Сделайте 2 шага:
          </p>
          <div style="background:var(--bg-ice);border:1px solid var(--subtle-border);border-radius:8px;padding:10px 12px;font-size:13px;line-height:1.5;color:var(--text-primary);">
            ${ios ? `
              1. Откройте на iPhone <strong>Настройки -> Уведомления -> IntraService</strong> и включите <strong>Допуск уведомлений</strong>.<br>
              2. Если открыто в Safari (не на экране «Домой»), сначала добавьте сайт: <strong>Поделиться -> На экран «Домой»</strong>.
            ` : `
              1. Нажмите на иконку настроек сайта/замка слева от адреса <strong>${esc(window.location.host || 'intraservice-mobile.lantaservice.ru')}</strong>.<br>
              2. Переключите пункт <strong>«Уведомления»</strong> в положение <strong>«Разрешить»</strong> (или нажмите «Сбросить разрешения»).
            `}
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <button type="button" class="btn btn-primary" id="notif-help-recheck">Проверить снова</button>
            <button type="button" class="btn btn-outline" id="notif-help-inapp">Включить звуковые оповещения в окне</button>
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#close-notif-help').onclick = closeActiveModal;
    modalRoot.querySelector('#notif-help-recheck').onclick = () => {
      const cur = getNotifPermState();
      state.notificationPermission = cur;
      if (cur === 'granted') {
        state.modal = null;
        renderModal();
        showToast('Уведомления разрешены и включены', 'success');
        if (repo.session) {
          processWebNotificationsForTickets(repo.session.userId, state.buckets.IN_WORK).catch(() => {});
        }
        render();
      } else if (cur === 'default') {
        state.modal = null;
        renderModal();
        requestNotificationPermissionSync(true);
      } else {
        showToast('В настройках браузера всё ещё стоит запрет на уведомления', 'error');
      }
    };
    modalRoot.querySelector('#notif-help-inapp').onclick = () => {
      state.inAppAlertsEnabled = true;
      try { localStorage.setItem('intra_pwa_inapp_alerts', '1'); } catch (err) { console.debug('[modal:ls]', err); }
      playAlertTone();
      state.modal = null;
      renderModal();
      showToast('Звуковые и экранные оповещения о новых заявках и сроках включены', 'success');
      render();
    };
    installModalFocusTrap(modalRoot, { allowBackdropClose: true, closeActiveModal });
    return;
  }

  if (m.kind === 'HOTKEY_MAP') {
    const isFs = Boolean(typeof document !== 'undefined' && (document.fullscreenElement || document.webkitFullscreenElement));
    modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-sheet modal-sheet-wide" role="dialog" aria-modal="true" aria-labelledby="hotkey-modal-title">
          <div class="modal-head-row">
            <strong id="hotkey-modal-title" style="font-size:17px;display:inline-flex;align-items:center;gap:8px;">
              ${svgIcon('keyboard', 19)} Горячие клавиши
            </strong>
            <button type="button" class="icon-btn-close" id="close-hotkey-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
          </div>
          <div style="font-size:12.5px;color:var(--text-secondary);">
            Работают на русской и английской раскладке (по физическим клавишам).
          </div>
          <div class="hotkey-map-list">
            ${STORM_HOTKEYS.map((hk) => `
              <div class="hotkey-map-row">
                <kbd class="hotkey-kbd">${esc(hk.keys)}</kbd>
                <span class="hotkey-desc">${esc(hk.desc)}</span>
              </div>
            `).join('')}
          </div>
          <div style="display:flex;gap:8px;justify-content:space-between;align-items:center;flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" id="hotkey-toggle-fs-btn">
              ${isFs ? 'Выйти из полного экрана (F11)' : 'На весь экран (F11)'}
            </button>
            <button type="button" class="btn btn-primary btn-sm" id="close-hotkey-done-btn">Готово</button>
          </div>
        </div>
      </div>
    `;
    modalRoot.querySelector('#close-hotkey-modal').onclick =
      modalRoot.querySelector('#close-hotkey-done-btn').onclick = closeActiveModal;
    modalRoot.querySelector('#hotkey-toggle-fs-btn')?.addEventListener('click', () => {
      toggleDocumentFullscreen().finally(() => {
        if (state.modal?.kind === 'HOTKEY_MAP') renderModal();
      });
    });
    installModalFocusTrap(modalRoot, { allowBackdropClose: true, closeActiveModal });
    return;
  }

  if (m.kind === 'IMAGE_PREVIEW') {
    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="preview-backdrop">
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="img-preview-title">
          <div class="modal-head-row">
            <strong id="img-preview-title" style="font-size:15px;">${esc(m.title)}</strong>
            <button type="button" class="icon-btn-close" id="close-preview-modal" aria-label="Закрыть">${svgIcon('close', 20)}</button>
          </div>
          <img src="${esc(m.url)}" alt="${esc(m.title)}" style="width:100%;max-height:70dvh;object-fit:contain;border-radius:8px;background:#0F172A;">
        </div>
      </div>
    `;
    modalRoot.querySelector('#close-preview-modal').onclick = closeActiveModal;
    installModalFocusTrap(modalRoot, { allowBackdropClose: true, closeActiveModal });
  }
}

export const STORM_HOTKEYS = [
  { keys: 'F11', desc: 'Полноэкранный режим (включить / вернуть исходный размер)' },
  { keys: 'Esc', desc: 'Закрыть окно / подсказку / выйти из полного экрана / назад' },
  { keys: 'F1 или ?', desc: 'Открыть или закрыть карту горячих клавиш' },
  { keys: 'Ctrl + K / Ctrl + F', desc: 'Перейти к строке поиска' },
  { keys: 'Ctrl + ,', desc: 'Открыть настройки оформления и сервера' },
  { keys: 'F5 или Ctrl + R', desc: 'Обновить данные текущего экрана' },
  { keys: 'Ctrl + 1..4', desc: 'Вкладки менеджера: Инженеры / Карта / Статистика / Маршруты' }
];

export function isTypingTarget(target) {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = String(target.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = String(target.type || 'text').toLowerCase();
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'file'].includes(type);
  }
  return false;
}

export function resolveGlobalHotkeyAction(ev, { hasModal = false } = {}) {
  if (!ev) return null;
  const code = String(ev.code || '');
  const key = String(ev.key || '');
  const ctrl = Boolean(ev.ctrlKey || ev.metaKey);
  const alt = Boolean(ev.altKey);
  const shift = Boolean(ev.shiftKey);
  const typing = isTypingTarget(ev.target);

  if (code === 'F11' || key === 'F11') {
    return { type: 'TOGGLE_FULLSCREEN' };
  }
  if (code === 'Escape' || key === 'Escape') {
    return { type: 'ESCAPE_LIFO' };
  }
  if ((code === 'F1' || key === 'F1') && !ctrl && !alt) {
    return { type: 'TOGGLE_HOTKEYS' };
  }
  if (!typing && !ctrl && !alt && ((shift && code === 'Slash') || key === '?')) {
    return { type: 'TOGGLE_HOTKEYS' };
  }
  if (ctrl && !alt && (code === 'KeyK' || code === 'KeyF')) {
    return { type: 'FOCUS_SEARCH' };
  }
  if (ctrl && !alt && code === 'Comma') {
    return { type: 'OPEN_SETTINGS' };
  }
  if ((code === 'F5' && !ctrl && !alt) || (ctrl && !alt && code === 'KeyR')) {
    return { type: 'REFRESH_VIEW' };
  }
  if (!hasModal && ctrl && !alt && /^Digit[1-6]$/.test(code)) {
    const idx = Number(code.slice(5)) - 1;
    return { type: 'SWITCH_TAB_INDEX', index: idx };
  }
  return null;
}

export async function toggleDocumentFullscreen() {
  if (typeof document === 'undefined') return false;
  const docEl = document.documentElement;
  const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  try {
    if (isFs) {
      if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
      return false;
    }
    if (docEl?.requestFullscreen) {
      await docEl.requestFullscreen();
      return true;
    }
    if (docEl?.webkitRequestFullscreen) {
      docEl.webkitRequestFullscreen();
      return true;
    }
  } catch {
    // Ignore browser fullscreen policy restrictions
  }
  return isFs;
}

export function dispatchGlobalHotkey(ev, ctx) {
  const {
    state,
    managerPortal,
    closeActiveModal,
    render,
    renderModal,
    onRefreshView,
    onBackFromDetail,
    onSwitchListTab
  } = ctx;
  const action = resolveGlobalHotkeyAction(ev, { hasModal: Boolean(state.modal) });
  if (!action) return false;
  if (action.type === 'TOGGLE_FULLSCREEN') {
    ev.preventDefault();
    toggleDocumentFullscreen();
    return true;
  }
  if (action.type === 'ESCAPE_LIFO') {
    if (state.modal) {
      ev.preventDefault();
      closeActiveModal();
    } else if (state.activeStatusTooltip) {
      ev.preventDefault();
      state.activeStatusTooltip = null;
      render();
    } else if (typeof document !== 'undefined' && (document.fullscreenElement || document.webkitFullscreenElement)) {
      ev.preventDefault();
      toggleDocumentFullscreen();
    } else if (state.screen === 'DETAIL') {
      ev.preventDefault();
      onBackFromDetail?.();
    } else if (state.screen === 'MANAGER_PORTAL') {
      if (managerPortal.selectedStatsEngineerLogin) {
        ev.preventDefault();
        managerPortal.selectedStatsEngineerLogin = '';
        managerPortal.statsEngineerDetail = null;
        render();
      } else if (managerPortal.selectedEngineerLogin) {
        ev.preventDefault();
        managerPortal.selectedEngineerLogin = '';
        render();
      } else if (managerPortal.mapSelectedLogin) {
        ev.preventDefault();
        managerPortal.mapSelectedLogin = '';
        managerPortal._notifyUiUpdate();
      }
    }
    return true;
  }
  ev.preventDefault();
  if (action.type === 'TOGGLE_HOTKEYS') {
    state.modal = state.modal?.kind === 'HOTKEY_MAP' ? null : { kind: 'HOTKEY_MAP' };
    renderModal();
  } else if (action.type === 'OPEN_SETTINGS') {
    state.modal = { kind: 'SETTINGS', section: 'appearance' };
    renderModal();
  } else if (action.type === 'FOCUS_SEARCH') {
    if (state.screen === 'LIST') document.getElementById('search-input')?.focus();
    else if (state.screen === 'MANAGER_PORTAL') managerPortal.focusActiveSearch();
  } else if (action.type === 'REFRESH_VIEW') {
    onRefreshView?.();
  } else if (action.type === 'SWITCH_TAB_INDEX') {
    if (state.screen === 'MANAGER_PORTAL') {
      const mgrTabs = ['ENGINEERS', 'MAP', 'STATS', 'GEO_HISTORY'];
      if (mgrTabs[action.index]) managerPortal.switchTab(mgrTabs[action.index]);
    } else if (state.screen === 'LIST') {
      onSwitchListTab?.(action.index);
    }
  }
  return true;
}
