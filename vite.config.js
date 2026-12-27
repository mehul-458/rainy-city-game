import { defineConfig } from 'vite';

const SDK = {
  crazygames: 'https://sdk.crazygames.com/crazygames-sdk-v3.js',
  poki: 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js',
};

// npm run build            -> dist/web (keys 0-9 and F work)
// npm run build:crazygames -> dist/crazygames
// npm run build:poki       -> dist/poki
export default defineConfig(({ mode }) => {
  const platform = SDK[mode] ? mode : 'web';
  return {
    base: './',
    define: { __PLATFORM__: JSON.stringify(platform), __DEBUG__: JSON.stringify(platform === 'web') },
    build: { outDir: `dist/${platform}`, emptyOutDir: true, chunkSizeWarningLimit: 900 },
    plugins: [{
      name: 'platform-sdk',
      transformIndexHtml: () => (SDK[platform] ? [{ tag: 'script', attrs: { src: SDK[platform] }, injectTo: 'head' }] : []),
    }],
  };
});
