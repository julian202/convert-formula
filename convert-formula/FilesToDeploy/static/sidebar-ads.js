(function () {
  'use strict';

  var sidebar = document.getElementById('mySidebar');
  var template = sidebar && sidebar.querySelector('template[data-sidebar-ad]');
  if (!template) return;

  // Watch menu toggles and viewport changes without changing navigation behavior.
  var observer = new MutationObserver(loadWhenVisible);
  observer.observe(sidebar, { attributes: true, attributeFilter: ['style', 'class'] });
  window.addEventListener('resize', loadWhenVisible);
  loadWhenVisible();

  function loadWhenVisible() {
    if (!template.isConnected || !sidebar.getClientRects().length ||
        window.getComputedStyle(sidebar).visibility !== 'visible') return;

    // Keeping the slot inside a template also prevents another unit's push()
    // from finding and initializing this ad while the mobile sidebar is hidden.
    template.replaceWith(template.content);
    observer.disconnect();
    window.removeEventListener('resize', loadWhenVisible);
    (window.adsbygoogle = window.adsbygoogle || []).push({});
  }
}());
