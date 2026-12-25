import fs from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** The libraries end up inside the page, so their license notices have to travel with it. */
function notices(): Plugin {
  return {
    name: 'license-notices',
    apply: 'build',
    closeBundle() {
      const names = Object.keys(JSON.parse(fs.readFileSync('package.json', 'utf8')).dependencies);
      const text = names.map(n => {
        const dir = `node_modules/${n}`, file = fs.readdirSync(dir).find(f => /^licen[sc]e/i.test(f));
        // clipper-lib keeps its notice in the comment at the top of the source.
        const notice = file ? fs.readFileSync(`${dir}/${file}`, 'utf8') : fs.readFileSync(`${dir}/clipper.js`, 'utf8').match(/\/\*[\s\S]*?\*\//)?.[0];
        if (!notice || !/copyright|license/i.test(notice)) throw new Error(`No license notice found for ${n}`);
        return `${n}\n\n${notice.trim()}`;
      });
      const own = fs.readFileSync('LICENSE', 'utf8').trim();
      const body = [`Shadowstack\n\n${own}`, ...text].join('\n\n==========\n\n').replace(/--/g, '- -');
      fs.appendFileSync('dist/index.html', `\n<!--\nLicenses\n\n${body}\n-->\n`);
    },
  };
}

// One self-contained HTML file, so it also works by double-clicking it.
export default defineConfig({ base: './', define: { __APP_VERSION__: JSON.stringify(JSON.parse(fs.readFileSync('package.json', 'utf8')).version) }, plugins: [viteSingleFile(), notices()], build: { chunkSizeWarningLimit: 2000 } });
