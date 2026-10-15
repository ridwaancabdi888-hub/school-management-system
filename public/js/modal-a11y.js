(function exposeModalA11y(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.ModalA11y = api;
}(typeof globalThis !== 'undefined' ? globalThis : window, function createApi() {
  const focusableSelector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
  ].join(',');

  function createDialogController({ backdrop, dialog, closeButton, documentRef = document, onClose }) {
    const previousFocus = documentRef.activeElement;
    let closed = false;

    const getFocusable = () => [...dialog.querySelectorAll(focusableSelector)]
      .filter(element => element.getAttribute('aria-hidden') !== 'true');

    function close() {
      if (closed) return;
      closed = true;
      documentRef.removeEventListener('keydown', handleKeydown);
      onClose();
      previousFocus?.focus?.();
    }

    function handleKeydown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = getFocusable();
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable.at(-1);
      const active = documentRef.activeElement;
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    closeButton.addEventListener('click', close);
    backdrop.addEventListener('click', event => {
      if (event.target === backdrop) close();
    });
    documentRef.addEventListener('keydown', handleKeydown);

    const initialFocus = getFocusable()[0] || dialog;
    initialFocus.focus();
    return { close };
  }

  return { createDialogController };
}));
