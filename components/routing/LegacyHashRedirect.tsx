'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { resolveLegacyHash } from '@/lib/curriculum/registry';

/**
 * Client-side legacy hash-route migration (Batch 8.3 — Phase 27.2).
 * Redirects bookmarked fragments like `/#hub/sql` -> `/sql` using router.replace()
 * so browser history stays clean. Explicitly maps `/#learn/pandas` -> `/pandas?notice=learn-unavailable`
 * and never silently opens Python Learn.
 */
export default function LegacyHashRedirect() {
  const router = useRouter();

  useEffect(() => {
    const apply = () => {
      if (!window.location.hash) return;
      const target = resolveLegacyHash(window.location.hash);
      if (target && target !== '/') {
        router.replace(target);
      }
    };
    apply();
    window.addEventListener('hashchange', apply);
    return () => window.removeEventListener('hashchange', apply);
  }, [router]);

  return null;
}
