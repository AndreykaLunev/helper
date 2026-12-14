(function () {
  'use strict';

  var root = document.documentElement;
  var body = document.body;
  var progress = document.getElementById('progressBar');
  var topbar = document.querySelector('.topbar');
  var backTop = document.getElementById('backTop');
  var themeToggle = document.getElementById('themeToggle');
  var themeIcon = document.getElementById('themeIcon');
  var menuBtn = document.getElementById('menuBtn');
  var sidebarBackdrop = document.getElementById('sidebarBackdrop');
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll('.toc a[href^="#"]'));
  var tocMap = {};

  tocLinks.forEach(function (link) {
    tocMap[link.getAttribute('href').slice(1)] = link;
  });

  /* ---------- Theme ---------- */
  function updateThemeUi() {
    var isDark = root.dataset.theme === 'dark';
    if (themeIcon) themeIcon.textContent = isDark ? '☀️' : '🌙';
    if (themeToggle) {
      var label = isDark ? 'Включить светлую тему' : 'Включить тёмную тему';
      themeToggle.setAttribute('aria-label', label);
      themeToggle.title = label;
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#070d19' : '#0f172a');
  }

  updateThemeUi();
  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      var next = root.dataset.theme === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      try {
        localStorage.setItem('theme', next);
      } catch (e) {}
      updateThemeUi();
    });
  }

  /* ---------- OS tabs (macOS / Alt Linux) ---------- */
  function applyOS(os) {
    document.querySelectorAll('.os-tabs').forEach(function (group) {
      var buttons = Array.prototype.slice.call(group.querySelectorAll('.tab-btn'));
      var panels = Array.prototype.slice.call(group.querySelectorAll('.tab-panel'));
      var hasOS = buttons.some(function (b) {
        return b.dataset.os === os;
      });
      if (!hasOS) return;
      buttons.forEach(function (btn) {
        var active = btn.dataset.os === os;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
        btn.tabIndex = active ? 0 : -1;
      });
      panels.forEach(function (panel) {
        var active = panel.dataset.os === os;
        panel.classList.toggle('is-active', active);
        if (active) {
          panel.removeAttribute('hidden');
        } else {
          panel.setAttribute('hidden', '');
        }
      });
    });
  }

  var savedOS = 'macos';
  try {
    savedOS = localStorage.getItem('os-tab') || 'macos';
  } catch (e) {}

  document.querySelectorAll('.os-tabs').forEach(function (group) {
    var buttons = Array.prototype.slice.call(group.querySelectorAll('.tab-btn'));
    buttons.forEach(function (btn, index) {
      btn.addEventListener('click', function () {
        var os = btn.dataset.os;
        applyOS(os);
        try {
          localStorage.setItem('os-tab', os);
        } catch (e) {}
      });
      btn.addEventListener('keydown', function (event) {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        var nextIndex = (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
        var next = buttons[nextIndex];
        next.focus();
        next.click();
      });
    });
  });
  applyOS(savedOS);

  /* ---------- Copy code buttons ---------- */
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch (e) {}
    document.body.removeChild(ta);
  }

  document.querySelectorAll('.copy-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var block = btn.closest('.code-block');
      var code = block ? block.querySelector('pre code') : null;
      if (!code) return;
      var text = code.innerText || code.textContent || '';
      var done = function () {
        if (btn.dataset.busy === '1') return;
        btn.dataset.busy = '1';
        btn.classList.add('copied');
        btn.textContent = 'Скопировано';
        window.setTimeout(function () {
          btn.classList.remove('copied');
          btn.textContent = 'Копировать';
          btn.dataset.busy = '0';
        }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function () {
          fallbackCopy(text);
          done();
        });
      } else {
        fallbackCopy(text);
        done();
      }
    });
  });

  /* ---------- Artifact checkboxes ---------- */
  document.querySelectorAll('input[data-check]').forEach(function (cb) {
    var key = 'jenkins-playbook-check:' + cb.dataset.check;
    try {
      cb.checked = localStorage.getItem(key) === '1';
    } catch (e) {}
    cb.addEventListener('change', function () {
      try {
        localStorage.setItem(key, cb.checked ? '1' : '0');
      } catch (e) {}
    });
  });

  /* ---------- Mobile sidebar ---------- */
  function setNav(open) {
    body.classList.toggle('nav-open', open);
    if (menuBtn) {
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      menuBtn.setAttribute('aria-label', open ? 'Закрыть содержание' : 'Открыть содержание');
      menuBtn.textContent = open ? '✕' : '☰';
    }
  }

  if (menuBtn) {
    menuBtn.addEventListener('click', function () {
      setNav(!body.classList.contains('nav-open'));
    });
  }
  if (sidebarBackdrop) {
    sidebarBackdrop.addEventListener('click', function () {
      setNav(false);
    });
  }
  tocLinks.forEach(function (link) {
    link.addEventListener('click', function () {
      if (window.innerWidth <= 900) setNav(false);
    });
  });
  window.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && body.classList.contains('nav-open')) setNav(false);
  });
  window.addEventListener('resize', function () {
    if (window.innerWidth > 900 && body.classList.contains('nav-open')) setNav(false);
  });

  /* ---------- Scroll progress, active TOC, back-to-top ---------- */
  var headings = Array.prototype.slice
    .call(document.querySelectorAll('main section.module[id], main section.step-card[id]'))
    .filter(function (el) {
      return Object.prototype.hasOwnProperty.call(tocMap, el.id);
    });

  function updateActiveTOC() {
    var offset = 112;
    var activeId = '';
    for (var i = 0; i < headings.length; i++) {
      var rect = headings[i].getBoundingClientRect();
      if (rect.top <= offset) {
        activeId = headings[i].id;
      } else {
        break;
      }
    }
    if (!activeId && headings.length) activeId = headings[0].id;

    // If the page is scrolled to the bottom, highlight the last TOC entry.
    var scrollBottom = window.innerHeight + window.scrollY;
    if (scrollBottom >= document.documentElement.scrollHeight - 4 && tocLinks.length) {
      activeId = headings.length ? headings[headings.length - 1].id : activeId;
    }

    tocLinks.forEach(function (link) {
      var isActive = link.getAttribute('href') === '#' + activeId;
      link.classList.toggle('is-active', isActive);
      if (isActive) {
        link.setAttribute('aria-current', 'location');
      } else {
        link.removeAttribute('aria-current');
      }
    });
  }

  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      var scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var pct = max > 0 ? Math.min(100, Math.max(0, (scrollTop / max) * 100)) : 0;
      if (progress) progress.style.width = pct + '%';
      if (topbar) topbar.classList.toggle('scrolled', scrollTop > 8);
      if (backTop) backTop.classList.toggle('show', scrollTop > 560);
      updateActiveTOC();
      ticking = false;
    });
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  if (backTop) {
    backTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  /* If hash is present on load, make sure the target is visible. */
  if (window.location.hash) {
    var target = document.getElementById(window.location.hash.slice(1));
    if (target) window.setTimeout(function () {
      target.scrollIntoView();
    }, 60);
  }
})();
