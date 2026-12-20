// @ts-check
import { unlink } from 'node:fs/promises';
import { defineConfig } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  // The full HD jury recording exceeds the Cloudflare Pages 25 MiB limit.
  // Keep it on GitHub Pages and let public/_redirects route that one request.
  integrations: process.env.CF_PAGES ? [{
    name: 'github-pages-video',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        await unlink(new URL('video/friends-on-the-other-side.mp4', dir));
      },
    },
  }] : [],
  devToolbar: { enabled: false },
  redirects: {
    "/tech/cybersecurity/research/hoteldruid-vulnerability": "/tech/cybersecurity/hoteldruid-vulnerability/",
    "/about": "/#about",
  },
  vite: {
    plugins: [tailwindcss()]
  }
});