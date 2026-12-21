/* Runs before the app bundle so a failed script load cannot leave an empty page. */
// Sekai: the new look (/next/) is the normal one. Addresses of the old screens open the same page there,
// unless you've picked the old look (Settings › Old look) or the link asks for the old page (?old=1).
// The old Settings page and AniList's sign-in return stay here.
(function () {
  try {
    var params = new URLSearchParams(location.search);
    if (params.has('old') || localStorage.getItem('sekai:look') === 'old') return;
    var p = location.pathname, h = location.hash, to = null, m;
    if (p === '/' || p === '/index.html') to = h === '#manga' ? '#/home?mode=manga' : h.indexOf('#/') === 0 ? h : '#/home';
    else if ((m = p.match(/^\/title\/([^/]+)\/?$/))) to = '#/title/' + m[1];
    else if ((m = p.match(/^\/read\/([^/]+)\/([^/]+)\/?$/))) to = '#/read/' + m[1] + '/' + m[2];
    else if (p === '/discover') to = '#/discover' + location.search;
    else if (p === '/library' || p === '/history') to = '#/collection';
    else if (p === '/sources') to = '#/sources';
    else if (p === '/downloads') to = '#/downloads';
    if (to) { location.replace('/next/' + to); return; }
  } catch (e) { /* storage blocked: stay on the old look */ }
})();
(function () {
  // Sekai server mode: if the sign-in has run out, go back to the sign-in page.
  var nativeFetch = window.fetch && window.fetch.bind(window);
  if (nativeFetch) window.fetch = function () {
    return nativeFetch.apply(null, arguments).then(function (response) {
      if (response.status === 401 && response.headers.get('X-Sekai-Login') === '1') location.href = '/sekai-login';
      return response;
    });
  };
  function report(detail) {
    var status = document.getElementById('startup-status');
    if (!status) return;
    status.querySelector('h1').textContent = 'Sekai could not finish opening';
    document.getElementById('startup-message').textContent = 'The phone reached your PC, but the reader did not start.';
    document.getElementById('startup-help').hidden = false;
    document.getElementById('startup-detail').textContent = detail;
  }
  window.addEventListener('error', function (event) {
    if (event.target && event.target.tagName === 'SCRIPT') report('A reader script could not load. Try reloading the page.');
    else if (event.message) report(event.message);
  }, true);
  window.addEventListener('unhandledrejection', function (event) {
    report(event.reason && event.reason.message ? event.reason.message : 'The reader failed during startup.');
  });
  setTimeout(function () { report('The reader has not started after 15 seconds.'); }, 15000);
}());
