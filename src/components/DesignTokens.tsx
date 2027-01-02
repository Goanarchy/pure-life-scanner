"use client";

import { useEffect, useRef } from "react";

export function DesignTokens() {
  useEffect(() => {
    const style = document.createElement("style");
    style.id = "design-tokens";
    style.textContent = `
      /* ============================================================
         PURE LIFE SCANNER v2 — DESIGN TOKENS (hardcoded, no CSS vars)
         Injected via JS for guaranteed mobile compatibility
         ============================================================ */
      *,*::before,*::after{box-sizing:border-box}
      img,svg,video,canvas{max-width:100%}
      :root{
        /* Colors - Hardcoded for mobile */
        --bg:#0a1f1a;--bg-elev:#0f2a24;--surface:#13332b;--surface-2:#184439;--surface-3:#1f5a4c;
        --glass:rgba(255,255,255,0.06);--glass-strong:rgba(12,40,34,0.9);--scrim:rgba(5,25,20,0.6);
        --ink:#f8fffb;--ink-muted:#c4e4d8;--ink-faint:#8ab9a8;
        --stroke:rgba(248,255,251,0.12);--stroke-strong:rgba(248,255,251,0.24);
        --accent:#5eff94;--accent-ink:#062815;--accent-soft:rgba(94,255,148,0.18);
        --botanical:#42f58a;--botanical-soft:rgba(66,245,138,0.16);
        --crimson:#ff5e6b;--crimson-soft:rgba(255,94,107,0.16);
        --amber:#ffbf3d;--amber-soft:rgba(255,191,61,0.18);
        --cyan:#3dd6ff;--cyan-soft:rgba(61,214,255,0.16);
        --indigo:#9bb0ff;--indigo-soft:rgba(155,176,255,0.16);
        --canvas:#0a1f1a;--surface-1:#13332b;
        --radius-sm:8px;--radius-md:12px;--radius-lg:16px;--radius-xl:24px;--radius-pill:999px;
        --shadow:0 8px 24px rgba(0,0,0,0.2);--shadow-lg:0 16px 48px rgba(0,0,0,0.28);
        --transition:180ms cubic-bezier(0.22,1,0.36,1);
      }
      html[data-theme="ivory"]{background:#f4f3ee;color:#11201a}
      html[data-theme="ivory"] body{background:#f4f3ee;background-image:radial-gradient(900px 420px at 50% -6%,rgba(47,143,91,0.10),transparent 60%);color:#11201a}
      html[data-theme="ivory"]{
        --bg:#f4f3ee;--bg-elev:#ffffff;--surface:#eceae3;--surface-2:#e2e0d7;--surface-3:#d6d3c8;
        --glass:rgba(17,32,26,0.04);--glass-strong:rgba(255,255,255,0.92);--scrim:rgba(17,32,26,0.45);
        --ink:#11201a;--ink-muted:#44544d;--ink-faint:#6b7a73;
        --stroke:rgba(17,32,26,0.10);--stroke-strong:rgba(17,32,26,0.22);
        --accent:#1a8f52;--accent-ink:#ffffff;--accent-soft:rgba(26,143,82,0.12);
        --botanical:#1a8f52;--botanical-soft:rgba(26,143,82,0.12);
        --crimson:#cc3342;--crimson-soft:rgba(204,51,66,0.12);
        --amber:#b87400;--amber-soft:rgba(184,116,0,0.12);
        --cyan:#0e7a96;--cyan-soft:rgba(14,122,150,0.12);
        --canvas:#f4f3ee;--surface-1:#ffffff;
      }
      @media (prefers-color-scheme:dark){html:not([data-theme="ivory"]){color-scheme:dark}}
      html{background:#0a1f1a;color:#f8fffb;overflow-x:clip;-webkit-text-size-adjust:100%;scroll-behavior:smooth}
      html[data-theme="ivory"]{background:#f4f3ee;color:#11201a}
      html[data-theme="ivory"] body{background:#f4f3ee;background-image:radial-gradient(900px 420px at 50% -6%,rgba(47,143,91,0.10),transparent 60%);color:#11201a}
      html[data-theme="ivory"]{
        --bg:#f4f3ee;--bg-elev:#ffffff;--surface:#eceae3;--surface-2:#e2e0d7;--surface-3:#d6d3c8;
        --glass:rgba(17,32,26,0.04);--glass-strong:rgba(255,255,255,0.92);--scrim:rgba(17,32,26,0.45);
        --ink:#11201a;--ink-muted:#44544d;--ink-faint:#6b7a73;
        --stroke:rgba(17,32,26,0.10);--stroke-strong:rgba(17,32,26,0.22);
        --accent:#1a8f52;--accent-ink:#ffffff;--accent-soft:rgba(26,143,82,0.12);
        --botanical:#1a8f52;--botanical-soft:rgba(26,143,82,0.12);
        --crimson:#cc3342;--crimson-soft:rgba(204,51,66,0.12);
        --amber:#b87400;--amber-soft:rgba(184,116,0,0.12);
        --cyan:#0e7a96;--cyan-soft:rgba(14,122,150,0.12);
        --canvas:#f4f3ee;--surface-1:#ffffff;
      }
      @media (prefers-color-scheme:dark){html:not([data-theme="ivory"]){color-scheme:dark}}
      body{margin:0;min-height:100dvh;overflow-x:clip;background:#0a1f1a;background-image:radial-gradient(1100px 520px at 50% -8%,rgba(94,255,148,0.10),transparent 62%),radial-gradient(760px 420px at 100% 12%,rgba(61,214,255,0.06),transparent 60%);background-attachment:fixed;color:#f8fffb;font-family:var(--font-body,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);font-size:15px;line-height:1.55;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;overscroll-behavior-y:none}
      /* Jerarquía tipográfica con las fuentes Google ya cargadas */
      h1,h2,h3{font-family:var(--font-display,inherit);letter-spacing:-0.025em;line-height:1.15}
      .pls-display{font-family:var(--font-display,inherit);letter-spacing:-0.03em}
      .pls-mono{font-family:var(--font-mono,ui-monospace,monospace);font-variant-numeric:tabular-nums;letter-spacing:-0.01em}
      .pls-eyebrow{font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#8ab9a8}
      /* Elevación consistente */
      .pls-e1{box-shadow:0 1px 2px rgba(0,0,0,0.28),0 8px 20px -12px rgba(0,0,0,0.5)}
      .pls-e2{box-shadow:0 2px 6px rgba(0,0,0,0.3),0 18px 40px -20px rgba(0,0,0,0.62)}
      .pls-e3{box-shadow:0 4px 10px rgba(0,0,0,0.32),0 30px 64px -26px rgba(0,0,0,0.7)}
      .pls-inset-hl{box-shadow:inset 0 1px 0 rgba(255,255,255,0.07)}
      /* Skeleton de carga */
      .pls-skeleton{position:relative;overflow:hidden;background:rgba(248,255,251,0.07)}
      .pls-skeleton::after{content:"";position:absolute;inset:0;transform:translateX(-100%);background:linear-gradient(90deg,transparent,rgba(248,255,251,0.14),transparent);animation:pls-shimmer 1.25s infinite}
      /* Tarjetas "glass" (vidrio real sin backdrop-filter: degradado + borde + sombra en capas) */
      .pls-glass{
        background:linear-gradient(160deg,rgba(255,255,255,0.085) 0%,rgba(255,255,255,0.035) 46%,rgba(255,255,255,0.02) 100%);
        border:1px solid rgba(248,255,251,0.12);
        box-shadow:inset 0 1px 0 rgba(255,255,255,0.10),0 2px 6px rgba(0,0,0,0.28),0 22px 48px -24px rgba(0,0,0,0.7);
      }
      .pls-glass-strong{
        background:linear-gradient(165deg,rgba(23,57,47,0.92) 0%,rgba(16,42,35,0.9) 100%);
        border:1px solid rgba(248,255,251,0.14);
        box-shadow:inset 0 1px 0 rgba(255,255,255,0.10),0 26px 60px -26px rgba(0,0,0,0.8);
      }
      /* Orbes de ambiente (solo transform/opacity) */
      /* Carrusel horizontal con snap (deslizar para ver más, sin apilar) */
      .pls-snap{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;padding:4px 2px 10px;scrollbar-width:none}
      .pls-snap::-webkit-scrollbar{display:none}
      .pls-snap-item{scroll-snap-align:center;flex:0 0 auto}
      .pls-orb{position:fixed;border-radius:9999px;pointer-events:none;z-index:0;filter:blur(0px)}
      .pls-orb-a{width:340px;height:340px;left:-120px;top:-90px;background:radial-gradient(circle,rgba(94,255,148,0.16),transparent 65%);animation:pls-float 9s ease-in-out infinite}
      .pls-orb-b{width:300px;height:300px;right:-110px;top:16%;background:radial-gradient(circle,rgba(61,214,255,0.12),transparent 65%);animation:pls-float 11s ease-in-out infinite reverse}
      .pls-orb-c{width:280px;height:280px;left:8%;bottom:-120px;background:radial-gradient(circle,rgba(255,191,61,0.10),transparent 65%);animation:pls-float 13s ease-in-out infinite}
      button,a,label,summary{-webkit-tap-highlight-color:transparent}
      ::selection{background:rgba(94,255,148,0.35);color:#f8fffb}
      :focus-visible{outline:2px solid #5eff94;outline-offset:2px;border-radius:10px}
      @keyframes pls-spin{to{transform:rotate(360deg)}}
      @keyframes spin{to{transform:rotate(360deg)}}
      @keyframes pls-shimmer{100%{transform:translateX(100%)}}
      @keyframes pls-scanline{0%{transform:translateY(-2%)}50%{transform:translateY(102%)}100%{transform:translateY(-2%)}}
      @keyframes pls-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
      @keyframes pls-pulse-soft{0%,100%{opacity:0.55}50%{opacity:1}}
      .pls-scanline{animation:pls-scanline 2.4s cubic-bezier(0.45,0,0.55,1) infinite}
      .pls-float{animation:pls-float 3.6s ease-in-out infinite}
      .pls-pulse-soft{animation:pls-pulse-soft 1.8s ease-in-out infinite}
      /* Rejillas responsivas (se apilan en pantallas angostas) */
      .pls-steps{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
      .pls-proscons{display:grid;grid-template-columns:1fr 1fr;gap:12px}
      .pls-demo{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
      .pls-nutrient-cols{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
      @media (max-width:430px){
        .pls-steps{grid-template-columns:1fr}
        .pls-proscons{grid-template-columns:1fr}
        .pls-nutrient-cols{grid-template-columns:1fr}
      }
      @media (max-width:360px){.pls-demo{grid-template-columns:1fr}}
      /* Motion */
      @media (prefers-reduced-motion:reduce){*, *::before, *::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}}
      /* Scrollbar */
      @supports selector(::-webkit-scrollbar){::-webkit-scrollbar{width:8px;height:8px}::-webkit-scrollbar-thumb{background:rgba(248,255,251,0.24);border-radius:999px}::-webkit-scrollbar-track{background:transparent}}
    `;
    document.head.appendChild(style);
    return () => { const el = document.getElementById("design-tokens"); if (el) el.remove(); };
  }, []);
  return null;
}