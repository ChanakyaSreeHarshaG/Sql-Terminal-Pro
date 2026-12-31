'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Moon, RotateCcw, Sun, Type, WrapText } from 'lucide-react';
import SozoAppHeader from './SozoAppHeader';

export default function SettingsPageView() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [fontSize, setFontSize] = useState(16);
  const [wordWrap, setWordWrap] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    queueMicrotask(() => {
      const t = localStorage.getItem('sql_terminal_theme');
      if (t === 'light' || t === 'dark') setTheme(t);
      const f = Number(localStorage.getItem('sql_terminal_font_size'));
      if ([14, 15, 16, 17, 18].includes(f)) setFontSize(f);
      const w = localStorage.getItem('sql_terminal_word_wrap');
      if (w === 'true') setWordWrap(true);
    });
  }, []);

  const flash = (msg: string) => {
    setSavedMsg(msg);
    window.setTimeout(() => setSavedMsg(''), 1800);
  };

  const applyTheme = (next: 'dark' | 'light') => {
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    document.documentElement.classList.toggle('dark', next === 'dark');
    try { localStorage.setItem('sql_terminal_theme', next); } catch { /* noop */ }
    flash(`Theme set to ${next === 'dark' ? 'Graphite Dark' : 'Warm Porcelain Light'}.`);
  };

  const applyFont = (sz: number) => {
    setFontSize(sz);
    try { localStorage.setItem('sql_terminal_font_size', String(sz)); } catch { /* noop */ }
    flash(`Editor font size set to ${sz}px.`);
  };

  const applyWrap = (next: boolean) => {
    setWordWrap(next);
    try { localStorage.setItem('sql_terminal_word_wrap', String(next)); } catch { /* noop */ }
    flash(`Word wrap ${next ? 'enabled' : 'disabled'}.`);
  };

  const resetLayout = () => {
    try { localStorage.removeItem('sql_terminal_layout'); } catch { /* noop */ }
    flash('Workspace panel layout reset to defaults.');
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}>
      <SozoAppHeader />
      <main className="min-h-0 flex-1 overflow-y-auto scroll-pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto w-full max-w-[760px] space-y-6 px-4 py-8 sm:px-8">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
          <Link href="/" className="hover:underline">Home</Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>Settings</span>
        </nav>

        <header className="space-y-1">
          <h1 className="text-[26px] font-semibold tracking-[-0.025em]">Settings</h1>
          <p className="text-[13.5px]" style={{ color: 'var(--text-secondary)' }}>
            Preferences are stored strictly locally in your browser. Zero accounts or tracking.
          </p>
        </header>

        {savedMsg && (
          <div role="status" className="rounded-[6px] border px-3.5 py-2 text-[12.5px]" style={{ borderColor: 'var(--accent-border)', backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
            {savedMsg}
          </div>
        )}

        <section className="divide-y rounded-[10px] border" style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-sidebar)' }}>
          <div className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="flex items-center gap-3">
              {theme === 'dark' ? <Moon className="h-4.5 w-4.5" style={{ color: 'var(--accent)' }} /> : <Sun className="h-4.5 w-4.5" style={{ color: 'var(--accent)' }} />}
              <div>
                <h2 className="text-[14.5px] font-semibold">Appearance</h2>
                <p className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>Choose Graphite Dark or Warm Porcelain Light.</p>
              </div>
            </div>
            <div className="flex gap-2">
              {(['dark', 'light'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={theme === t}
                  onClick={() => applyTheme(t)}
                  className="rounded-[6px] border px-3 py-1.5 text-[12.5px] font-medium cursor-pointer"
                  style={{
                    borderColor: theme === t ? 'var(--accent)' : 'var(--border)',
                    backgroundColor: theme === t ? 'var(--accent-soft)' : 'var(--bg-panel)',
                    color: theme === t ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  {t === 'dark' ? 'Graphite Dark' : 'Porcelain Light'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="flex items-center gap-3">
              <Type className="h-4.5 w-4.5" style={{ color: 'var(--accent)' }} />
              <div>
                <h2 className="text-[14.5px] font-semibold">Editor font size</h2>
                <p className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>Applies to SQL, Python, and Pandas code editors.</p>
              </div>
            </div>
            <div className="flex gap-1.5">
              {[14, 15, 16, 17, 18].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  aria-pressed={fontSize === sz}
                  onClick={() => applyFont(sz)}
                  className="rounded-[5px] border px-2.5 py-1 font-mono text-[12px] cursor-pointer"
                  style={{
                    borderColor: fontSize === sz ? 'var(--accent)' : 'var(--border)',
                    backgroundColor: fontSize === sz ? 'var(--accent-soft)' : 'var(--bg-panel)',
                    color: fontSize === sz ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  {sz}px
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="flex items-center gap-3">
              <WrapText className="h-4.5 w-4.5" style={{ color: 'var(--accent)' }} />
              <div>
                <h2 className="text-[14.5px] font-semibold">Default word wrap</h2>
                <p className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>Wrap long lines automatically inside code editors.</p>
              </div>
            </div>
            <button
              type="button"
              aria-pressed={wordWrap}
              onClick={() => applyWrap(!wordWrap)}
              className="rounded-[6px] border px-3 py-1.5 text-[12.5px] font-medium cursor-pointer"
              style={{
                borderColor: wordWrap ? 'var(--accent)' : 'var(--border)',
                backgroundColor: wordWrap ? 'var(--accent-soft)' : 'var(--bg-panel)',
                color: wordWrap ? 'var(--accent)' : 'var(--text-primary)',
              }}
            >
              {wordWrap ? 'Enabled' : 'Disabled'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="flex items-center gap-3">
              <RotateCcw className="h-4.5 w-4.5" style={{ color: 'var(--text-secondary)' }} />
              <div>
                <h2 className="text-[14.5px] font-semibold">Workspace layout</h2>
                <p className="text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>Restore default split-pane editor dimensions.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={resetLayout}
              className="rounded-[6px] border px-3 py-1.5 text-[12.5px] font-medium cursor-pointer"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
            >
              Reset layout
            </button>
          </div>
        </section>
        </div>
      </main>
    </div>
  );
}
