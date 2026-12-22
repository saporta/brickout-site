import { useEffect } from 'react';

// Live text wrap around the turning hologram glasses (LOG 02).
//
// CSS can't wrap text around a turning 3D object, so this
// lays the text out itself: for every line it asks the glasses for the span
// they cover at that height (GlassesModel's silhouette), and fills the free
// space left and right of it word by word. It re-flows whenever the glasses
// have turned a little, so the text shifts and fills the gaps as they rotate.
//
// The original <p>s stay in the page (visually hidden) for screen readers and
// copy/paste; the flowed lines are drawn next to them, aria-hidden.
// The box height is reserved for the longest layout over a full turn, so the
// page never jumps. Off on narrow screens, where the columns stack.

const MIN_WIDTH = 721; // matches the 720px mobile breakpoint
const PAD_X = 14; // px between text and the glasses
const PAD_Y = 3;
const MIN_SEGMENT_CHARS = 8; // don't squeeze words into slivers narrower than this
const RESERVE_ANGLES = 24; // turn samples used to reserve the height
const RELAYOUT_STEP = 0.004; // radians of turn between re-flows

const COLUMNS = [
  { sources: '.log--02 .log-body p' },
];
const FRAME = '.log--02'; // positioned parent of the glasses: shared coordinates

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// Words with their styled runs ("at," / "never" accent ...).
function readTokens(p) {
  const tokens = [];
  let joinNext = false;
  const walk = (node, accent) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent;
      const parts = text.split(/\s+/);
      parts.forEach((part, i) => {
        if (!part) return;
        const glue = i === 0 && joinNext && !/^\s/.test(text);
        if (glue && tokens.length) tokens[tokens.length - 1].runs.push({ text: part, accent });
        else tokens.push({ runs: [{ text: part, accent }], width: 0 });
      });
      joinNext = !/\s$/.test(text);
      return;
    }
    const isAccent = accent || node.classList?.contains('accent');
    node.childNodes.forEach((child) => walk(child, isAccent));
  };
  walk(p, false);
  return tokens;
}

export default function useFlowText(sectionRef, silhouetteRef) {
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return undefined;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    let cols = []; // active columns
    let active = false;

    const activate = () => {
      cols = COLUMNS.map(({ sources }) => {
        const ps = [...section.querySelectorAll(sources)];
        ps.forEach((p) => { p.classList.add('flow-source'); });
        const host = document.createElement('div');
        host.className = 'flow-host';
        host.setAttribute('aria-hidden', 'true');
        ps[ps.length - 1].after(host);
        return { ps, host, paras: ps.map(readTokens), pool: [] };
      });
      active = true;
    };

    const deactivate = () => {
      cols.forEach(({ ps, host }) => {
        ps.forEach((p) => p.classList.remove('flow-source'));
        host.remove();
      });
      cols = [];
      active = false;
    };

    // Font metrics from the source paragraphs; word widths measured once.
    const measure = () => {
      cols.forEach((col) => {
        const cs = getComputedStyle(col.ps[0]);
        const size = parseFloat(cs.fontSize);
        col.size = size;
        col.lh = parseFloat(cs.lineHeight) || size * 1.3;
        const font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const accentFont = `800 ${cs.fontSize} ${cs.fontFamily}`;
        ctx.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
        Object.assign(col.host.style, {
          fontFamily: cs.fontFamily,
          fontSize: cs.fontSize,
          fontWeight: cs.fontWeight,
          letterSpacing: cs.letterSpacing,
          lineHeight: `${col.lh}px`,
        });
        ctx.font = font;
        col.space = ctx.measureText(' ').width;
        col.minSeg = ctx.measureText('m').width * MIN_SEGMENT_CHARS;
        col.paras.forEach((tokens) => tokens.forEach((tok) => {
          tok.width = tok.runs.reduce((sum, run) => {
            ctx.font = run.accent ? accentFont : font;
            return sum + ctx.measureText(run.text).width;
          }, 0);
        }));
      });
    };

    // Covered span between two section-y values, from the silhouette rows.
    const exclusion = (bands, y0, y1) => {
      if (!bands) return null;
      const r0 = Math.max(0, Math.floor((y0 - bands.top) / bands.rowH));
      const r1 = Math.min(bands.min.length - 1, Math.floor((y1 - bands.top) / bands.rowH));
      let lo = Infinity;
      let hi = -Infinity;
      for (let r = r0; r <= r1; r += 1) {
        if (bands.min[r] < lo) lo = bands.min[r];
        if (bands.max[r] > hi) hi = bands.max[r];
      }
      return lo === Infinity ? null : [bands.left + lo, bands.left + hi];
    };

    // Lay one column out; returns the line pieces and where the text ends.
    const layout = (col, bands, box) => {
      const { lh, space, minSeg } = col;
      const W = box.width;
      const pieces = [];
      let y = 0;
      col.paras.forEach((tokens) => {
        let i = 0;
        while (i < tokens.length) {
          const ex = exclusion(bands, box.top + y - PAD_Y, box.top + y + lh + PAD_Y);
          let segs = [[0, W]];
          if (ex) {
            const a = ex[0] - box.left - PAD_X;
            const b = ex[1] - box.left + PAD_X;
            segs = [[0, Math.min(a, W)], [Math.max(b, 0), W]].filter(([s, e]) => e - s >= minSeg);
          }
          for (let s = 0; s < segs.length && i < tokens.length; s += 1) {
            const [x0, x1] = segs[s];
            const start = i;
            let lineW = 0;
            while (i < tokens.length) {
              const w = tokens[i].width + (i > start ? space : 0);
              if (lineW + w > x1 - x0 + 0.5) break;
              lineW += w;
              i += 1;
            }
            if (i === start && x1 - x0 >= W - 1) i += 1; // a word wider than the column: place it anyway
            if (i > start) pieces.push({ x: x0, y, tokens: tokens.slice(start, i) });
          }
          y += lh;
          if (y > 20000) return; // safety
        }
      });
      return { pieces, end: y };
    };

    const boxOf = (host) => {
      const s = section.querySelector(FRAME).getBoundingClientRect();
      const r = host.getBoundingClientRect();
      return { left: r.left - s.left, top: r.top - s.top, width: r.width };
    };

    const render = (col, pieces) => {
      pieces.forEach((piece, i) => {
        let el = col.pool[i];
        if (!el) {
          el = document.createElement('div');
          el.className = 'flow-line';
          col.host.appendChild(el);
          col.pool[i] = el;
        }
        const html = piece.tokens.map((tok) => tok.runs
          .map((run) => (run.accent ? `<strong class="accent">${esc(run.text)}</strong>` : esc(run.text)))
          .join('')).join(' ');
        const key = `${piece.x.toFixed(1)}|${piece.y}|${html}`;
        if (el.dataset.key !== key) {
          el.dataset.key = key;
          el.style.transform = `translate(${piece.x}px, ${piece.y}px)`;
          el.innerHTML = html;
          el.hidden = false;
        }
      });
      for (let i = pieces.length; i < col.pool.length; i += 1) {
        if (!col.pool[i].hidden) { col.pool[i].hidden = true; col.pool[i].dataset.key = ''; }
      }
    };

    // Reserve the height of the longest layout over a full turn, so the page
    // never jumps while the glasses spin.
    const reserve = () => {
      const api = silhouetteRef.current;
      const angles = api ? RESERVE_ANGLES : 1;
      const bandsAt = Array.from({ length: angles }, (_, k) => (
        api ? api.bands((k / angles) * Math.PI * 2) : null));
      cols.forEach((col) => {
        const box = boxOf(col.host);
        const end = bandsAt.reduce((m, bands) => Math.max(m, layout(col, bands, box).end), 0);
        col.host.style.height = `${end}px`;
      });
    };

    let frame;
    let lastAngle = NaN;
    let lastApi = null;
    let needsReserve = true;
    let lastWidth = 0;

    const tick = () => {
      frame = requestAnimationFrame(tick);
      const wide = window.innerWidth >= MIN_WIDTH;
      if (wide !== active) {
        if (wide) activate(); else deactivate();
        needsReserve = true;
      }
      if (!active) return;

      const api = silhouetteRef.current;
      if (api !== lastApi) { lastApi = api; needsReserve = true; }
      if (needsReserve) {
        measure();
        reserve();
        needsReserve = false;
        lastAngle = NaN;
      }
      const angle = api ? api.angle() : 0;
      if (Math.abs(angle - lastAngle) < RELAYOUT_STEP) return;
      lastAngle = angle;
      const bands = api ? api.bands(angle) : null;
      cols.forEach((col) => render(col, layout(col, bands, boxOf(col.host)).pieces));
    };
    frame = requestAnimationFrame(tick);

    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      if (w !== lastWidth) { lastWidth = w; needsReserve = true; }
    });
    ro.observe(section);
    document.fonts.ready.then(() => { needsReserve = true; });

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      deactivate();
    };
  }, [sectionRef, silhouetteRef]);
}
