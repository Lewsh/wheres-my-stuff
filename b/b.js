/* The button exists only for a well formed label code. No request, nothing stored. */
(function () {
  'use strict';
  function draw() {
    var slot = document.getElementById('open');
    var id = location.hash.slice(1);
    slot.textContent = '';
    if (!/^[A-Za-z0-9]{10}$/.test(id)) return;
    var p = document.createElement('p');
    p.textContent = 'Is it yours?';
    var a = document.createElement('a');
    a.className = 'button';
    a.href = 'wheresmystuff://b/' + id;
    a.textContent = 'Open it in the app';
    slot.appendChild(p);
    slot.appendChild(a);
  }
  window.addEventListener('hashchange', draw);
  draw();
})();
