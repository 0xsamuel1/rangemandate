import http from 'node:http';
import fs from 'node:fs/promises';
const files={'/':'dist/index.html','/index.html':'dist/index.html','/app.js':'dist/app.js'};
const portFlag=process.argv.indexOf('--port');
const port=portFlag>=0?Number(process.argv[portFlag+1]):5173;
http.createServer(async(req,res)=>{const file=files[new URL(req.url,'http://localhost').pathname];if(!file){res.writeHead(404);res.end('Not found');return;}res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':'text/html');res.end(await fs.readFile(file));}).listen(port,'0.0.0.0',()=>console.log(`RangeMandate running on http://localhost:${port}`));
