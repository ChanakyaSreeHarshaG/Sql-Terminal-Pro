import type { MetadataRoute } from 'next';
import { PUBLIC_SITEMAP_PATHS } from '@/lib/curriculum/registry';

const BASE = 'https://sql-terminal-pro.vercel.app';

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return PUBLIC_SITEMAP_PATHS.map((p) => ({
    url: `${BASE}${p === '/' ? '' : p}`,
    lastModified: now,
    changeFrequency: p === '/' ? 'weekly' : 'monthly',
    priority: p === '/' ? 1.0 : p.split('/').length <= 2 ? 0.8 : 0.6,
  }));
}
