/* RetargetMe viewer: shared helpers for index.html and real_tasks.html.
 * Card data comes from window.RTM_DATA (inlined by evaluation/sync_viewer.py)
 * or, when that is missing, from viewer_data.json. */
(function () {
  'use strict';

  const THEME_KEY = 'rtm-viewer-theme';
  function storedTheme() {
    try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; }
  }
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t === 'dark' ? 'dark' : 'light');
  }
  const urlTheme = new URLSearchParams(location.search).get('theme');
  applyTheme(urlTheme === 'dark' || urlTheme === 'light' ? urlTheme : storedTheme() || 'light');

  const ICONS = {
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>',
    expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
    cube: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M3 7l9 5 9-5M12 12v10"/></svg>',
    force: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    cabinet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 12h16M10 7.5h4M10 16.5h4"/></svg>',
  };

  const NAV = [
    ['index.html', '总览'],
    ['real_tasks.html', '真实任务库'],
    ['assembly.html', '3D 装配'],
    ['force3d.html', '3D 力场'],
    ['workflow.html', '流水线'],
  ];

  function mountNav(active) {
    const host = document.getElementById('topnav');
    if (!host) return;
    const links = NAV.map(([href, zh]) =>
      `<a href="${href}"${href === active ? ' class="on" aria-current="page"' : ''}>${zh}</a>`).join('');
    host.innerHTML = `<div class="wrap">
      <a class="brand" href="index.html"><span class="brand-mark">R</span>RetargetMe <small>Real2Sim Benchmark</small></a>
      <nav class="navlinks" aria-label="站点导航">${links}</nav>
      <button class="theme-btn" id="themeBtn" type="button" aria-label="切换明暗主题"></button>
    </div>`;
    const btn = document.getElementById('themeBtn');
    const paint = () => {
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      btn.innerHTML = (dark ? ICONS.sun : ICONS.moon) + `<span class="tlabel">${dark ? '浅色' : '深色'}</span>`;
    };
    paint();
    btn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* storage unavailable */ }
      paint();
    });
  }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function verdictPill(t) {
    const v = t.review.verdict;
    const s = t.review.score != null ? ` ${t.review.score}/30` : '';
    if (v === 'KEEP') return `<span class="pill pill-keep"><span class="dot"></span>KEEP${s}</span>`;
    if (v === 'REWORK') return `<span class="pill pill-rework"><span class="dot"></span>REWORK${s}</span>`;
    if (v === 'DROP') return `<span class="pill pill-fail"><span class="dot"></span>DROP${s}</span>`;
    return '<span class="pill pill-outline">待 Stage 3.5 评审</span>';
  }
  function tierPill(t) {
    if (t.tier === 'hard') return '<span class="pill pill-outline">Tier 1 Hard</span>';
    if (t.tier === 'gap') return '<span class="pill pill-outline">Tier 2 Gap</span>';
    return t.tier ? `<span class="pill pill-outline">${esc(t.tier)}</span>` : '';
  }
  function fmtN(v) {
    if (v == null) return '–';
    return v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
  }
  function barsHTML(t) {
    const a = t.audit;
    if (!a.present || a.tool_passed == null) return '<div class="muted" style="font-size:12px">Stage 3 审计尚未运行</div>';
    const eps = a.episodes || 40;
    const pct = (n) => Math.max(0, Math.min(100, (100 * (n || 0)) / eps));
    let force = '';
    if (a.bare_peak_n != null && a.tool_peak_n != null) {
      const gain = a.force_ratio != null && a.force_ratio >= 1.2
        ? `<span class="gain">↓ ${a.force_ratio >= 10 ? a.force_ratio.toFixed(1) : a.force_ratio.toFixed(2)}×</span>` : '';
      force = `<div class="force-line">峰值接触力（中位数） <b>${fmtN(a.bare_peak_n)} N</b> → <b>${fmtN(a.tool_peak_n)} N</b> ${gain}</div>`;
    }
    return `<div class="bars">
      <div class="bar-row" title="最佳裸爪策略：${esc(a.bare_tier)}"><span class="b-label">裸 2F-85</span><span class="b-track"><span class="b-fill bare" style="width:${pct(a.bare_passed)}%;display:block"></span></span><span class="b-val">${a.bare_passed}/${eps}</span></div>
      <div class="bar-row" title="工具层级：${esc(a.tool_tier)}"><span class="b-label">被动工具</span><span class="b-track"><span class="b-fill tool" style="width:${pct(a.tool_passed)}%;display:block"></span></span><span class="b-val">${a.tool_passed}/${eps}</span></div>
    </div>${force}`;
  }
  function gatesHTML(t, gatesMeta) {
    const sc = t.review.scores || {};
    if (!Object.keys(sc).length) return '';
    return '<div class="gates">' + gatesMeta.map((g) => {
      const v = sc[g.key];
      if (v == null) return '';
      const cls = v >= 4 ? 'g-hi' : v <= 2 ? 'g-lo' : '';
      return `<span class="gate ${cls}" title="${esc(g.key)} ${esc(g.zh)}">${g.key} <b>${v}</b></span>`;
    }).join('') + '</div>';
  }
  function stageHTML(t, opts) {
    const m = t.media || {};
    const o = opts || {};
    if (!m.poster && !m.mp4) return '<div class="stage"><div class="noimg">暂无渲染对比</div></div>';
    const img = m.poster ? `<img src="${esc(m.poster)}" alt="${esc(t.id)} 裸爪 vs 工具对比" loading="${o.eager ? 'eager' : 'lazy'}" decoding="async">` : '';
    const play = m.mp4 ? `<button class="play" type="button" data-play="${esc(t.id)}" aria-label="播放 ${esc(t.id)} 对比视频"><span>${ICONS.play}</span></button>` : '';
    const zoom = `<button class="zoom" type="button" data-zoom="${esc(t.id)}" aria-label="放大查看">${ICONS.expand}</button>`;
    const tag = o.tag ? `<span class="stage-tag">${esc(o.tag)}</span>` : '';
    return `<div class="stage" data-stage="${esc(t.id)}">${img}${play}${zoom}${tag}</div>`;
  }
  function videoHTML(m, autoplay) {
    if (!m || !m.mp4) return m && m.poster ? `<img src="${esc(m.poster)}" alt="">` : '';
    return `<video controls loop muted playsinline ${autoplay ? 'autoplay' : 'preload="none"'}${m.poster ? ` poster="${esc(m.poster)}"` : ''}>
      <source src="${esc(m.mp4)}" type="video/mp4">${m.webm ? `<source src="${esc(m.webm)}" type="video/webm">` : ''}</video>`;
  }
  function playInline(stageEl, media) {
    stageEl.innerHTML = videoHTML(media, true);
    const v = stageEl.querySelector('video');
    if (v) { const p = v.play(); if (p && p.catch) p.catch(() => {}); }
  }

  function ensureLightbox() {
    let lb = document.getElementById('lightbox');
    if (lb) return lb;
    lb = document.createElement('div');
    lb.id = 'lightbox';
    lb.className = 'lightbox';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.innerHTML = '<button class="lb-close" type="button" aria-label="关闭">×</button><div class="lb-inner"><div class="lb-media"></div><div class="lb-cap"></div></div>';
    document.body.appendChild(lb);
    const close = () => { lb.classList.remove('open'); lb.querySelector('.lb-media').innerHTML = ''; };
    lb.addEventListener('click', (e) => { if (e.target === lb || e.target.classList.contains('lb-close')) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && lb.classList.contains('open')) close(); });
    lb._close = close;
    return lb;
  }
  function openLightbox(media, caption, preferVideo) {
    const lb = ensureLightbox();
    lb.querySelector('.lb-media').innerHTML = preferVideo && media.mp4
      ? videoHTML(media, true)
      : `<img src="${esc(media.poster || '')}" alt="${esc(caption)}">`;
    lb.querySelector('.lb-cap').textContent = caption || '';
    lb.classList.add('open');
  }

  function loadData() {
    if (window.RTM_DATA && Array.isArray(window.RTM_DATA.tasks)) return Promise.resolve(window.RTM_DATA);
    return fetch('viewer_data.json', { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error('viewer_data.json HTTP ' + r.status);
      return r.json();
    });
  }

  function fmtTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return iso;
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function assemblyHref(id) { return 'assembly.html?task=' + encodeURIComponent(id); }
  function forceHref(id) { return 'force3d.html?task=' + encodeURIComponent(id); }

  window.RTM = {
    ICONS, esc, mountNav, verdictPill, tierPill, barsHTML, gatesHTML, stageHTML, videoHTML,
    playInline, openLightbox, loadData, fmtTime, fmtN, assemblyHref, forceHref,
  };
})();
