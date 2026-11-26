import fs from 'node:fs/promises';
import {build} from 'esbuild';
await fs.mkdir('dist',{recursive:true});
await fs.copyFile('web/index.html','dist/index.html');
await build({entryPoints:['web/app.js'],bundle:true,format:'esm',outfile:'dist/app.js',minify:true});
console.log('Built deployable dashboard in dist/');
