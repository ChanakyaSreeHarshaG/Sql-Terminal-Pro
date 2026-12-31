'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, Bookmark, Home, Menu, Moon, Search, Settings, Sun, X } from 'lucide-react';
import { SozoLogoMark } from '@/components/shell/SozoBrandMarks';
import GlobalSearchModal from './GlobalSearchModal';

export default function SozoAppHeader({
  onThemeChange,
}: {
  onThemeChange?: (next: 'dark' | 'light') => void;
} = {}) {
  const pathname = usePathname() || '/';
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem('sql_terminal_theme');
    if (saved === 'light' || saved === 'dark') {
      queueMicrotask(() => setTheme(saved));
      document.documentElement.setAttribute('data-theme', saved);
      document.documentElement.classList.toggle('dark', saved === 'dark');
    }
    const onThemeEvent = (ev: Event) => {
      const next = (ev as CustomEvent<'dark' | 'light'>).detail;
      if (next === 'light' || next === 'dark') setTheme(next);
    };
    window.addEventListener('sozo-theme-change', onThemeEvent);
    return () => window.removeEventListener('sozo-theme-change', onThemeEvent);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        // Do not hijack Ctrl/Cmd+K while actively typing inside a code editor textarea
        if (tag === 'textarea' || (document.activeElement as HTMLElement)?.isContentEditable) return;
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    document.documentElement.classList.toggle('dark', next === 'dark');
    try { localStorage.setItem('sql_terminal_theme', next); } catch { /* noop */ }
    onThemeChange?.(next);
    window.dispatchEvent(new CustomEvent('sozo-theme-change', { detail: next }));
  };

  const navItems = [
    { href: '/', label: 'Home', icon: Home, active: pathname === '/' },
    { href: '/progress', label: 'Progress', icon: BarChart3, active: pathname.startsWith('/progress') },
    { href: '/saved', label: 'Saved', icon: Bookmark, active: pathname.startsWith('/saved') },
    { href: '/settings', label: 'Settings', icon: Settings, active: pathname.startsWith('/settings') },
  ];

  return (
    <>
      <header
        className="sticky top-0 z-40 flex h-[60px] [@media(max-height:480px)]:h-[46px] shrink-0 items-center justify-between gap-4 border-b px-4 sm:px-6"
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
      >
        <Link href="/" className="flex shrink-0 items-center gap-2.5 text-[15.5px] font-semibold tracking-[-0.02em]">
          <SozoLogoMark size={24} />
          <span>SOZO <span style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>Data Lab</span></span>
        </Link>

        <nav aria-label="Global navigation" className="hidden md:flex items-center gap-1">
          {navItems.map((it) => {
            const Icon = it.icon;
            return (
              <Link
                key={it.href}
                href={it.href}
                aria-current={it.active ? 'page' : undefined}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] px-3 text-[13px] font-medium transition-colors"
                style={{
                  color: it.active ? 'var(--accent)' : 'var(--text-secondary)',
                  backgroundColor: it.active ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{it.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-keyshortcuts="Control+K Meta+K"
            className="inline-flex h-8 items-center gap-2 rounded-[6px] border px-2.5 text-[12px] cursor-pointer"
            style={{
              borderColor: 'var(--border)',
              backgroundColor: 'var(--bg-app)',
              color: 'var(--text-secondary)',
            }}
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Search</span>
            <kbd aria-hidden="true" className="hidden lg:inline rounded-[3px] border px-1 py-0.5 font-mono text-[10px]" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
              Ctrl K
            </kbd>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="ide-icon-btn grid h-8 w-8 place-items-center rounded-[6px] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenu((v) => !v)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenu}
            className="ide-icon-btn grid h-8 w-8 place-items-center rounded-[6px] md:hidden cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            {mobileMenu ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {mobileMenu && (
        <nav
          aria-label="Mobile global navigation"
          className="flex flex-wrap gap-2 border-b px-4 py-3 md:hidden"
          style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border)' }}
        >
          {navItems.map((it) => {
            const Icon = it.icon;
            return (
              <Link
                key={it.href}
                href={it.href}
                onClick={() => setMobileMenu(false)}
                className="inline-flex items-center gap-1.5 rounded-[6px] border px-3 py-1.5 text-[12.5px] font-medium"
                style={{
                  borderColor: it.active ? 'var(--accent-border)' : 'var(--border)',
                  color: it.active ? 'var(--accent)' : 'var(--text-primary)',
                  backgroundColor: it.active ? 'var(--accent-soft)' : 'var(--bg-panel)',
                }}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{it.label}</span>
              </Link>
            );
          })}
        </nav>
      )}

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
