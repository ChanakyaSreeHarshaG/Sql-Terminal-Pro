import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/progress', '/saved', '/settings', '/sql/interview', '/python/interview', '/pandas/interview'],
      },
    ],
    sitemap: 'https://sql-terminal-pro.vercel.app/sitemap.xml',
  };
}
