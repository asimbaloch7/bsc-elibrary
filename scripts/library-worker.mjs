import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Only Vite's content-addressed application code, styles and brand mark.
// No copies of the SPA document, API responses or user-provided content.
export function libraryWorker() {
  return {
    name: 'bsc-library-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const assets = Object.keys(bundle)
        .filter(path => /^assets\/(?:[\w.-]+\.(?:js|css)|logo-256-[\w-]+\.webp)$/.test(path))
        .map(path => '/' + path).sort();
      const logo = assets.find(path => path.endsWith('.webp'));
      if (!logo) this.error('Missing BSC library mark for the offline page');
      const read = file => readFileSync(new URL('../src/pwa/' + file, import.meta.url), 'utf8');
      const offline = read('offline.html').replace('{{logo}}', logo);
      const worker = read('sw.js');
      const version = createHash('sha256').update(JSON.stringify(assets)).update(offline)
        .update(worker).digest('hex').slice(0, 16);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: 'self.BSC_BUILD = ' + JSON.stringify({ version, assets, offline }) + ';\n' + worker,
      });
    },
  };
}
