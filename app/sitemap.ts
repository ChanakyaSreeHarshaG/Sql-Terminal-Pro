import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: 'https://sql-terminal-pro.vercel.app/',
      lastModified: new Date('2026-12-31'),
      changeFrequency: 'weekly',
      priority: 1,
    },
  ];
}
