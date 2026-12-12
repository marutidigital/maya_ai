import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {defineConfig} from 'vite';
import tailwindcss from '@tailwindcss/vite';

const shell = ['/icon.svg', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest', '/maya-orb.webp'];

export default defineConfig({
  plugins: [
    tailwindcss(),
    {
      name: 'maya-offline-shell',
      apply: 'build',
      enforce: 'post',
      generateBundle(_options, bundle) {
        const source = readFileSync(new URL('./src/service-worker.js', import.meta.url), 'utf8');
        const buildFiles = Object.keys(bundle).filter(path => path.startsWith('assets/'));
        const hash = createHash('sha256').update(source).update(JSON.stringify(buildFiles));
        for (const file of shell) hash.update(readFileSync(new URL('./public' + file, import.meta.url)));
        this.emitFile({
          type: 'asset', fileName: 'sw.js',
          source: source.replace('SHELL_CACHE_NAME', JSON.stringify('maya-shell-' + hash.digest('hex').slice(0, 14)))
            .replace('SHELL_FILE_LIST', JSON.stringify(['/', ...shell, ...buildFiles.map(path => '/' + path)]))
        });
      }
    }
  ],
  oxc: {jsx: {runtime: 'automatic'}},
  build: {
    target: ['chrome111', 'edge111', 'firefox128', 'safari16.4'],
    assetsInlineLimit: 0,
    rolldownOptions: {
      onLog(level, log, handle) {
        // The browser bundle has no React Server Component boundaries.
        if (log.code !== 'MODULE_LEVEL_DIRECTIVE' || !String(log.id).includes('node_modules')) handle(level, log);
      }
    }
  }
});
