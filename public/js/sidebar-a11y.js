(function exposeSidebarA11y(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SidebarA11y = api;
}(typeof globalThis !== 'undefined' ? globalThis : window, function createApi() {
  const focusableSelector = [
    'a[href]',
    'button:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
  ].join(',');

  function createSidebarController({
    sidebar,
    backdrop,
    toggle,
    main,
    documentRef = document,
    body = document.body,
    mobileQuery = window.matchMedia('(max-width: 900px)')
  }) {
    let open = false;

    const getFocusable = () => [...sidebar.querySelectorAll(focusableSelector)]
      .filter(element => element.getAttribute('aria-hidden') !== 'true');

    function handleKeydown(event) {
      if (!open) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = getFocusable();
      if (!focusable.length) {
        event.preventDefault();
        sidebar.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable.at(-1);
      const active = documentRef.activeElement;
      if (event.shiftKey && (active === first || !sidebar.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !sidebar.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    function openSidebar() {
      if (open || !mobileQuery.matches) return;
      open = true;
      sidebar.classList.add('open');
      backdrop.classList.add('open');
      toggle.setAttribute('aria-expanded', 'true');
      main.setAttribute('inert', '');
      body.classList.add('sidebar-open');
      documentRef.addEventListener('keydown', handleKeydown);
      (getFocusable()[0] || sidebar).focus();
    }

    function close({ restoreFocus = true } = {}) {
      if (!open) return;
      open = false;
      sidebar.classList.remove('open');
      backdrop.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
      main.removeAttribute('inert');
      body.classList.remove('sidebar-open');
      documentRef.removeEventListener('keydown', handleKeydown);
      if (restoreFocus && mobileQuery.matches) toggle.focus();
    }

    toggle.setAttribute('aria-expanded', 'false');
    toggle.addEventListener('click', () => (open ? close() : openSidebar()));
    backdrop.addEventListener('click', () => close());
    sidebar.addEventListener('click', event => {
      if (event.target.closest?.('a[href]')) close({ restoreFocus: false });
    });
    mobileQuery.addEventListener?.('change', event => {
      if (!event.matches) close({ restoreFocus: false });
    });

    return { open: openSidebar, close, isOpen: () => open };
  }

  return { createSidebarController };
}));
