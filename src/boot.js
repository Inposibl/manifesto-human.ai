(function () {
  var d = document.documentElement;
  d.classList.add('js');
  try {
    var s = JSON.parse(localStorage.getItem('mh-reader') || '{}');
    // The colours chosen in the reader also apply to the pages about rules, rights and support.
    if (s.theme && (d.hasAttribute('data-reader') || d.hasAttribute('data-themed'))) d.dataset.theme = s.theme;
    if (s.size && d.hasAttribute('data-reader')) d.dataset.size = s.size;
  } catch (e) { /* storage is optional */ }
})();
