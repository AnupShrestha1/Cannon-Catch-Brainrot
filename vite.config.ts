import { defineConfig, loadEnv, type Plugin } from 'vite';

const CRAZYGAMES_SDK = '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js" async data-portal-sdk></script>';
const POKI_SDK = '<script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js" async data-portal-sdk></script>';
// Playgama asks for Bridge as the first script in <head>, loaded synchronously (not async).
const PLAYGAMA_SDK = '<script src="https://bridge.playgama.com/v2/stable/playgama-bridge.js" data-portal-sdk></script>';

const Y8_SDK = '<script src="https://cdn.y8.com/minimal-sdk/2-0/y8.min.js" async data-portal-sdk></script>';

/** Bridge reads this file from next to index.html. Interstitials at the end of flights, rewarded on request. */
const PLAYGAMA_CONFIG = {
  advertisement: {
    interstitial: { preloadOnStart: true },
    rewarded: { preloadOnStart: true },
  },
};

/**
 * The portal's SDK script in index.html: CrazyGames by default, Poki with `--mode poki`, Playgama Bridge with
 * `--mode playgama`, Y8 with `--mode y8` (Playgama also gets playgama-bridge-config.json beside index.html, in dev and in the build). Builds also leave out
 * everything between <!-- dev-only --> and <!-- /dev-only --> (the tuning panel), so no test tools ship.
 */
function portal(mode: string): Plugin {
  return {
    name: 'portal-sdk',
    transformIndexHtml(html, ctx) {
      const sdk = mode === 'poki' ? POKI_SDK : mode === 'playgama' ? PLAYGAMA_SDK : mode === 'y8' ? Y8_SDK : CRAZYGAMES_SDK;
      let out = html.replace(CRAZYGAMES_SDK, sdk);
      if (!ctx.server) out = out.replace(/\s*<!-- dev-only -->[\s\S]*?<!-- \/dev-only -->/g, '');
      return out;
    },
    configureServer(server) {
      if (mode !== 'playgama') return;
      server.middlewares.use('/playgama-bridge-config.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(PLAYGAMA_CONFIG, null, 2));
      });
    },
    buildStart() {
      if (mode !== 'y8') return;
      const env = loadEnv(mode, process.cwd());
      for (const key of ['VITE_Y8_APP_ID', 'VITE_Y8_GAME_ID'])
        if (!env[key]) this.warn(`${key} is empty in .env.y8: this build has no Y8 ads${key.includes('APP') ? ', sign-in or cloud save' : ''}`);
    },
    generateBundle() {
      if (mode === 'playgama')
        this.emitFile({ type: 'asset', fileName: 'playgama-bridge-config.json', source: `${JSON.stringify(PLAYGAMA_CONFIG, null, 2)}\n` });
    },
  };
}

const OUT_DIR: Record<string, string> = { poki: 'dist-poki', playgama: 'dist-playgama', y8: 'dist-y8' };

// Relative asset paths so the build runs from any folder a portal serves it from.
// Three.js alone is ~500 kB minified, so the default chunk warning would always fire.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [portal(mode)],
  // host: listen on the local network too, so phones on the same Wi-Fi can open the dev server.
  server: { port: 5173, host: true },
  build: { chunkSizeWarningLimit: 1000, outDir: OUT_DIR[mode] ?? 'dist' },
}));
