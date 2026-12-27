/* Liquid glass preset: real refraction, edge light and colour fringing from the ybouane/liquidglass library, loaded only when the Liquid glass preset is on AND the person switched the effect on (it is off by default, experimental).
   Panels stay normal page elements; a glass pane is laid behind each visible one and follows it. If the library cannot load or WebGL is missing,
   everything falls back to the CSS glass in style.css and nothing else changes. */
const GlassFX = {
  URL: 'https://cdn.jsdelivr.net/npm/@ybouane/liquidglass/dist/index.js',
  SEL: '.rail, .card, .mcard, .lcard, .rcard, .tabs, .clk, .inc, .promo, .result',
  active: false, starting: false, failed: false, err: '', busy: false, again: false, panes: [], inst: null, root: null, lib: null, raf: 0, mo: null, t: 0,
  want() {
    return document.documentElement.dataset.preset === 'glass' && P.glassfx === true && !!window.WebGLRenderingContext;
  },
  sync() { const w = this.want(); if (w && !this.active && !this.starting && !this.failed) this.start(); else if (!w && (this.active || this.starting)) this.stop(); },
  cfg(el) {
    const cs = getComputedStyle(el), r = parseFloat(cs.borderTopLeftRadius) || 0;
    return { cornerRadius: Math.min(r, 40), zRadius: Math.min(Math.max(r, 12), 28), refraction: 0.6, blurAmount: 0.35, chromAberration: 0.04, edgeHighlight: 0.1, specular: 0.35, fresnel: 1, tintStrength: 0.08, brightness: 0.12, saturation: 0.25, shadowOpacity: 0.14, shadowSpread: 14, shadowOffsetY: 6 };
  },
  async start() {
    this.starting = true;
    try {
      if (!this.lib) this.lib = await import(this.URL);
      if (!this.starting) return;
      this.active = true; this.starting = false; document.documentElement.dataset.glassfx = '1';
      const m = document.getElementById('main'); this.mo = new MutationObserver(() => this.later()); if (m) this.mo.observe(m, { childList: true });
      this.onResize = () => this.later(); addEventListener('resize', this.onResize);
      await this.build(); this.loop();
    } catch (e) { this.failed = true; this.err = String(e && e.message || e); this.stop(); try { console.warn('Liquid glass effect unavailable, using the CSS version.', e); } catch (x) { } }
    this.starting = false;
  },
  later() { clearTimeout(this.t); this.t = setTimeout(() => { if (this.active) this.build(); }, 350); },
  visible(el) { const r = el.getBoundingClientRect(); return r.width > 24 && r.height > 24 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; },
  teardown() { try { if (this.inst && this.inst.destroy) this.inst.destroy(); } catch (e) { } this.inst = null; if (this.root) this.root.remove(); this.root = null; this.panes = []; },
  async build() {
    if (this.busy) { this.again = true; return; } this.busy = true;
    try {
      this.teardown();
      const root = document.createElement('div'); root.id = 'lgroot'; root.innerHTML = '<div class="lgbg"></div>';
      const els = [...document.querySelectorAll(this.SEL)].filter(el => this.visible(el)).slice(0, innerWidth < 600 ? 10 : 16);
      this.panes = els.map(el => { const d = document.createElement('div'); d.className = 'lgpane'; d.dataset.config = JSON.stringify(this.cfg(el)); root.appendChild(d); return { el, d, k: '' }; });
      document.body.insertBefore(root, document.body.firstChild); this.root = root; this.place(true);
      if (!this.panes.length) return;
      const LG = this.lib.default || this.lib.LiquidGlass || this.lib, ds = this.panes.map(p => p.d);
      try { this.inst = await LG.init({ root, glassElements: ds }); }
      catch (e) { try { if (this.inst && this.inst.destroy) this.inst.destroy(); } catch (x) { } this.inst = await LG.init({ root, glassElements: '.lgpane' }); }
    } catch (e) { this.failed = true; this.err = String(e && e.message || e); this.busy = false; this.stop(); try { console.warn('Liquid glass effect unavailable, using the CSS version.', e); } catch (x) { } return; }
    this.busy = false; if (this.again) { this.again = false; this.later(); }
  },
  /* keep every pane on top of its panel */
  place(first) {
    for (const p of this.panes) {
      if (!p.el.isConnected) { p.d.style.display = 'none'; continue; }
      const r = p.el.getBoundingClientRect(), k = Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.width) + ',' + Math.round(r.height);
      if (k === p.k) continue; const sized = !p.k || p.k.split(',').slice(2).join() !== k.split(',').slice(2).join(); p.k = k;
      /* plain left/top/width/height (the library reads layout positions); never replace the whole style, the library sets its own */
      const st = p.d.style; st.left = Math.round(r.left) + 'px'; st.top = Math.round(r.top) + 'px'; st.width = Math.round(r.width) + 'px'; st.height = Math.round(r.height) + 'px'; st.marginBottom = '-' + Math.round(r.height) + 'px';
      if (!first && this.inst && this.inst.markChanged && sized) { try { this.inst.markChanged(p.d); } catch (e) { } }
    }
  },
  loop() { cancelAnimationFrame(this.raf); const f = () => { if (!this.active) return; if (!this.busy) this.place(false); this.raf = requestAnimationFrame(f); }; this.raf = requestAnimationFrame(f); },
  stop() {
    this.active = false; this.starting = false; cancelAnimationFrame(this.raf); clearTimeout(this.t);
    if (this.mo) { this.mo.disconnect(); this.mo = null; } if (this.onResize) { removeEventListener('resize', this.onResize); this.onResize = null; }
    this.teardown(); document.documentElement.removeAttribute('data-glassfx');
  }
};
Acts.glassfx = () => { P.glassfx = P.glassfx !== true; saveP(); GlassFX.failed = false; GlassFX.sync(); Theme.render(); };
