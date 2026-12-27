/* The search of the hero. The app computed the answers (../index.json); this only matches the words. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('search'), input = $('q'), sizer = input.parentNode, found = $('found'), stage = $('stage'),
    none = $('none'), live = $('live'), canvas = stage.querySelector('.canvas');
  var SKIP = '';
  var data = null, loading = null, timer = 0, turn = 0, current = null, said = '';

  function plain(s) {
    return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss')
      .replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function clean(s) {
    return plain(s).replace(/^(where is my|where are my|wheres my|where s my|where is|where are) +/, '').replace(/^(my|the|an|a) +/, '');
  }
  /* Plural and singular, as far as endings go. */
  function forms(s) {
    var out = [s, s + 's', s + 'es'];
    if (/ies$/.test(s)) out.push(s.slice(0, -3) + 'y');
    if (/es$/.test(s)) out.push(s.slice(0, -2));
    if (/(s|n)$/.test(s)) out.push(s.slice(0, -1));
    if (/en$/.test(s)) out.push(s.slice(0, -2));
    if (s.length > 3) {
      var end = { i: ['o', 'e'], e: ['a', 'i'], o: ['i'], a: ['e'] }[s.slice(-1)];
      if (end) end.forEach(function (v) { out.push(s.slice(0, -1) + v); });
    }
    return out;
  }
  /* Edit distance with swapped neighbours counted as one. */
  function distance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var before = [], last = [], row, i, j;
    for (j = 0; j <= b.length; j++) last[j] = j;
    for (i = 1; i <= a.length; i++) {
      row = [i];
      for (j = 1; j <= b.length; j++) {
        row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
      }
      before = last; last = row;
    }
    return last[b.length];
  }

  function prepare(json) {
    json.things.forEach(function (t) {
      var names = [];
      Object.keys(t.n).forEach(function (lang) { t.n[lang].forEach(function (n) { names.push(plain(n)); }); });
      t.names = names.filter(Boolean);
      t.h = t.h.filter(function (h) { return h[0] !== SKIP; });
    });
    return json;
  }
  function load() {
    if (!loading) {
      loading = fetch('index.json').then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      }).then(function (j) { data = prepare(j); return data; }).catch(function (e) { loading = null; throw e; });
    }
    return loading;
  }

  /* The first tier that knows the word wins, even when the photos hold no such thing. */
  function match(q) {
    var words = q.split(' '), asked = forms(q);
    var tiers = [
      function (n) { return n === q ? 0 : -1; },
      function (n) { return asked.indexOf(n) >= 0 || forms(n).indexOf(q) >= 0 ? 0 : -1; },
      function (n) {
        if (q.length < 3) return -1;
        if (n.indexOf(q) === 0) return 0;
        var parts = n.split(' ');
        return words.every(function (w) { return parts.some(function (p) { return p.indexOf(w) === 0; }); }) ? 1 : -1;
      },
      function (n) {
        var max = q.length >= 8 ? 2 : q.length >= 4 ? 1 : 0;
        if (!max) return -1;
        var d = distance(q, n, max);
        return d <= max ? d : -1;
      }
    ];
    for (var i = 0; i < tiers.length; i++) {
      var hits = [];
      data.things.forEach(function (t, order) {
        var best = -1;
        t.names.forEach(function (n) {
          var s = tiers[i](n);
          if (s >= 0 && (best < 0 || s < best)) best = s;
        });
        if (best >= 0) hits.push({ t: t, score: best, order: order });
      });
      if (!hits.length) continue;
      hits.sort(function (a, b) { return a.score - b.score || a.order - b.order; });
      var strong = null, weak = null;
      hits.forEach(function (m) {
        m.t.h.forEach(function (h) {
          if (h[5] && !strong) strong = { thing: m.t, hit: h };
          if (!h[5] && !weak) weak = { thing: m.t, hit: h };
        });
      });
      return strong || weak;
    }
    return null;
  }

  /* Zoom towards the frame until it can be seen, and keep what is around it. */
  function place() {
    if (!current) return;
    var p = current.photo, h = current.hit, W = stage.clientWidth, H = stage.clientHeight;
    var bw = (h[3] - h[1]) / 1000 * p.w, bh = (h[4] - h[2]) / 1000 * p.h;
    var cover = Math.max(W / p.w, H / p.h);
    var scale = Math.max(cover, Math.min(.42 * W / bw, .42 * H / bh, cover * 3.4, 1.25));
    scale = Math.min(scale, .86 * W / bw, .72 * H / bh);
    var w = p.w * scale, hh = p.h * scale;
    var at = function (size, space, centre, aim) {
      return size <= space ? (space - size) / 2 : Math.min(0, Math.max(space - size, space * aim - size * centre));
    };
    canvas.classList.add('placed');
    canvas.style.width = w + 'px';
    canvas.style.left = at(w, W, (h[1] + h[3]) / 2000, .5) + 'px';
    canvas.style.top = at(hh, H, (h[2] + h[4]) / 2000, .46) + 'px';
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }
  function announce(text) {
    if (text !== said) { said = text; live.textContent = text; }
  }

  function showNone(first, second) {
    turn++;
    current = null;
    found.classList.add('nothing');
    canvas.hidden = true;
    none.hidden = false;
    none.firstElementChild.textContent = first;
    none.lastElementChild.textContent = second;
    announce(first + ' ' + second);
  }

  function show(result) {
    var mine = ++turn, id = result.hit[0], h = result.hit, photo = data.photos[id];
    var parts = photo.place.split(', '), where = parts.pop(), inside = parts.length ? 'in ' + parts.join(', ') : '';
    var name = result.thing.n.en[0], kind = h[5] ? 'Best match' : 'Looks similar';
    name = name.charAt(0).toUpperCase() + name.slice(1);
    var same = canvas.getAttribute('data-photo') === id && !canvas.hidden;
    var img = canvas.querySelector('img');
    if (canvas.getAttribute('data-photo') !== id) {
      img = new Image();
      img.alt = '';
      img.width = photo.w;
      img.height = photo.h;
      var small = window.innerWidth * (window.devicePixelRatio || 1) < 500;
      img.src = 'assets/photos/' + id + (small ? '-720' : '') + '.webp';
    }
    stage.setAttribute('aria-busy', 'true');
    var ready = img.decode ? img.decode().catch(function () {}) : Promise.resolve();
    ready.then(function () {
      if (mine !== turn) return;
      stage.removeAttribute('aria-busy');
      current = { photo: photo, hit: h };
      found.classList.remove('nothing');
      none.hidden = true;
      canvas.hidden = false;
      var frame = canvas.querySelector('.lit');
      canvas.classList.remove('slide');
      if (!same) {
        canvas.replaceChild(img, canvas.querySelector('img'));
        canvas.setAttribute('data-photo', id);
      }
      frame.className = h[5] ? 'lit' : 'lit weak';
      frame.style.left = h[1] / 10 + '%';
      frame.style.top = h[2] / 10 + '%';
      frame.style.width = (h[3] - h[1]) / 10 + '%';
      frame.style.height = (h[4] - h[2]) / 10 + '%';
      place();
      void canvas.offsetWidth;
      canvas.classList.add('slide');
      stage.setAttribute('aria-label', 'Photo of ' + where + ', with a frame on ' + name.toLowerCase());
      $('kind').textContent = kind;
      $('kind').className = h[5] ? 'kind' : 'kind weak';
      $('where').textContent = where;
      $('in').textContent = inside;
      $('thing').textContent = name;
      announce(kind + ': ' + name + '. ' + where + (inside ? ', ' + inside : '') + '.');
    });
  }

  function size() {
    sizer.setAttribute('data-v', input.value);
    sizer.classList.toggle('empty', !input.value);
  }
  function search(final) {
    clearTimeout(timer);
    var q = clean(input.value);
    if (!q) return;
    load().then(function () {
      if (q !== clean(input.value)) return;
      var r = match(q);
      if (r) show(r);
      else if (final) showNone('Not in these photos.', 'The app will say this too, rather than show you something else.');
    }).catch(function () {
      if (final) showNone('The search did not load.', 'Check the connection and try again.');
    });
  }

  input.readOnly = false;
  [form.querySelector('button'), $('words')].forEach(function (e) { e.hidden = false; });
  size();
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    search(true);
  });
  form.querySelector('.typed').addEventListener('click', function (e) {
    if (e.target !== input) input.focus();
  });
  input.addEventListener('input', function () {
    size();
    clearTimeout(timer);
    var q = clean(input.value);
    if (q.length < 3) return;
    /* While typing, only a found thing moves the drawer; "not found" waits for a real pause. */
    timer = setTimeout(function () {
      search(false);
      timer = setTimeout(function () { search(true); }, 1400);
    }, 300);
  });
  input.addEventListener('focus', function () {
    load().catch(function () {});
    setTimeout(function () { if (document.activeElement === input) input.select(); }, 0);
  });
  $('words').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    input.value = b.textContent;
    size();
    search(true);
  });

  /* The start state is in the page already: place it exactly, then fetch the answers. */
  var start = { photo: { w: 1600, h: 1067 }, hit: ['toolbox', 529, 148, 625, 294, 1] };
  current = start;
  place();
  if ('ResizeObserver' in window) new ResizeObserver(place).observe(stage);
  else window.addEventListener('resize', place);
  form.parentNode.addEventListener('pointerover', function () { load().catch(function () {}); }, { once: true });
  window.addEventListener('load', function () {
    if (window.matchMedia('(pointer: fine)').matches && !location.hash && window.scrollY === 0) input.focus({ preventScroll: true });
  });
})();
