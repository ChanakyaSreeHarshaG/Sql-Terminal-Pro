'use client';

import React, { useEffect, useRef } from 'react';

export function SozoLogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="currentColor"
      aria-hidden="true"
      style={{ color: 'var(--accent)', flexShrink: 0 }}
    >
      <path d="M1 9 16 1 31 9 16 17Z M1 16 5 14 16 20 27 14 31 16 16 24Z M1 23 5 21 16 27 27 21 31 23 16 31Z" />
    </svg>
  );
}

export function TechCardMark({ tech, size = 40 }: { tech: 'sql' | 'python' | 'pandas'; size?: number }) {
  if (tech === 'sql') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
        <g fill="#79baff" stroke="var(--bg-sidebar)" strokeWidth="2">
          <path d="M5 11v26a19 8 0 0 0 38 0V11Z" />
          <path d="M5 24a19 8 0 0 0 38 0" fill="none" />
          <ellipse cx="24" cy="11" rx="19" ry="8" />
        </g>
      </svg>
    );
  }
  if (tech === 'python') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
        <path
          fill="#539bd7"
          d="M13 13V8Q13 2 24 2T35 8V17Q35 23 29 23H19Q11 23 11 32V35H8Q2 35 2 24T8 15H24V13Z"
        />
        <path
          transform="rotate(180 24 24)"
          fill="#ffcf55"
          d="M13 13V8Q13 2 24 2T35 8V17Q35 23 29 23H19Q11 23 11 32V35H8Q2 35 2 24T8 15H24V13Z"
        />
        <circle cx="19" cy="8" r="2" fill="white" />
        <circle cx="29" cy="40" r="2" fill="white" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path stroke="#ad94fe" strokeWidth="5" d="M6 9v30M18 2v10m0 10v12M30 14v12m0 10v10M42 9v30" />
      <path stroke="#fcbb42" strokeWidth="5" d="M18 14v6" />
      <path stroke="#ef659a" strokeWidth="5" d="M30 28v6" />
    </svg>
  );
}

/**
 * Restrained ambient wave ribbon inside the Home Resume/Start hero card.
 * Respects prefers-reduced-motion (renders single calm static frame).
 */
export function SozoHeroWave() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    const start = performance.now();

    const draw = (now: number) => {
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#5ec9a7';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 0.85;

      const t = now - start;
      for (let n = 0; n < 48; n++) {
        const z = n / 47;
        ctx.beginPath();
        for (let x = 0; x <= w + 4; x += 5) {
          const a = x / w;
          const y =
            h *
            (0.52 +
              0.28 * z +
              (0.19 + 0.11 * Math.sin(z * 3.14)) *
                Math.sin(9.5 * a - 2.6 * z + 0.35 * Math.sin(t * 0.00045)) -
              0.3 * Math.exp(-Math.pow((a - 0.6 - z * 0.17) / 0.19, 2)) +
              0.1 * Math.cos(15 * a + z * 4));
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.globalAlpha = 0.16 + 0.36 * Math.pow(Math.cos(z * 5), 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      if (!reduce && t < 5000) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw(start);
    const onResize = () => draw(performance.now());
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 right-0 h-full w-[72%] opacity-28 sm:w-[62%] sm:opacity-95"
    />
  );
}
