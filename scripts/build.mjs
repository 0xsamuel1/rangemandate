import fs from 'node:fs/promises';
import {build} from 'esbuild';
await fs.mkdir('dist',{recursive:true});
for (const asset of ['styles.css', 'manifest.webmanifest', 'icon.svg']) {
 await fs.copyFile('web/' + asset, 'dist/' + asset);
}
const template = await fs.readFile('web/index.html', 'utf8');
for (const page of ['home', 'app', 'faucet', 'playground']) {
 const directory = page === 'home' ? 'dist' : 'dist/' + page;
 const html = template.replace(/data-page="(home|app|faucet|playground)"(?: hidden)?/g,
  (_, name) => 'data-page="' + name + '"' + (page === name ? '' : ' hidden'));
 await fs.mkdir(directory, {recursive: true});
 await fs.writeFile(directory + '/index.html', html);
}
await build({entryPoints:['web/app.js'],bundle:true,format:'esm',outfile:'dist/app.js',minify:true});
console.log('Built deployable dashboard in dist/');
