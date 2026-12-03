import {JSDOM} from 'jsdom';
import fs from 'node:fs';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const dom=new JSDOM(fs.readFileSync('web/index.html','utf8'),{runScripts:'outside-only',url:'https://rangemandate.test/playground/'});
const bundled=await build({entryPoints:['web/app.js'],bundle:true,format:'iife',write:false});
dom.window.eval(bundled.outputFiles[0].text);
const doc=dom.window.document, click=id=>doc.getElementById(id).click();
for (const [path, page] of [['/', 'home'], ['/faucet/', 'faucet']]) {
 const screen = new JSDOM(fs.readFileSync('web/index.html','utf8'), {
  runScripts: 'outside-only', url: 'https://rangemandate.test' + path,
 });
 screen.window.eval(bundled.outputFiles[0].text);
 assert.equal(screen.window.document.querySelector('[data-page="' + page + '"]').hidden, false);
 assert.equal(screen.window.document.querySelector('.cta').pathname, '/app/');
 assert.equal(screen.window.document.getElementById('wrap').disabled, true);
 screen.window.close();
}
click('rebalance');assert.match(doc.getElementById('message').textContent,/accepted/);
click('rebalance');assert.match(doc.getElementById('message').textContent,/Rejected/);
click('advance');doc.getElementById('lower').value='-60';doc.getElementById('upper').value='60';click('rebalance');assert.match(doc.getElementById('message').textContent,/Rejected/);
click('depositorTab');click('withdraw');assert.equal(doc.getElementById('balance').textContent,'$0.00');assert.equal(doc.getElementById('status').textContent,'Idle');
click('deposit');assert.equal(doc.getElementById('balance').textContent,'$1,000.00');
click('reset');assert.equal(doc.getElementById('status').textContent,'In range');
doc.querySelector('[data-move="300"]').click();assert.equal(doc.getElementById('status').textContent,'Out of range');
console.log('Passed dashboard flow checks: accepted/rejected rebalance, cooldown, width, withdrawal, funding, reset and price movement.');
dom.window.close();

const {Interface} = await import('ethers');
const reads = new Interface([
 'function depositor() view returns(address)', 'function curator() view returns(address)',
 'function manager() view returns(address)', 'function liquidity() view returns(uint128)',
 'function lowerTick() view returns(int24)', 'function upperTick() view returns(int24)',
 'function nextRebalance() view returns(uint256)', 'function balanceOf(address) view returns(uint256)',
 'function pool() view returns(address,address,uint24,int24,address)',
]);
const manager = '0x00b036b58a818b1bc34d502d3fe730db729e62ac';
const usdc = '0x31d0220469e10c4e71834a79b1f276d740d3768f';
const weth = '0x4200000000000000000000000000000000000006';
const app = new JSDOM(fs.readFileSync('web/index.html','utf8'), {
 runScripts: 'outside-only', url: 'https://rangemandate.test/app/',
});
const calls = [];
Object.assign(app.window, {Headers, Request, Response, fetch: async (_url, options) => {
 const {id, method, params} = JSON.parse(new TextDecoder().decode(options.body));
 let result;
 if (method === 'eth_chainId') result = '0x515';
 else if (method === 'eth_getTransactionReceipt') result = null;
 else if (method === 'eth_call') {
  const name = reads.getFunction(params[0].data.slice(0, 10)).name;
  calls.push(name);
  const value = {manager: [manager], depositor: [weth], curator: [weth], pool: [usdc, weth, 3000, 60, weth]}[name] ?? [0];
  result = reads.encodeFunctionResult(name, value);
 } else throw new Error('Unexpected RPC method ' + method);
 return Response.json({jsonrpc:'2.0', id, result});
}});
app.window.document.getElementById('chart').remove();
app.window.eval(bundled.outputFiles[0].text);
try {
 assert.equal(app.window.document.querySelector('[data-page="app"]').hidden, false);
 for (let i = 0; i < 100; i++) {
  if (app.window.document.getElementById('chainState').textContent.includes('Depositor')) break;
  await new Promise(resolve => setTimeout(resolve, 20));
 }
 assert.match(app.window.document.getElementById('chainState').textContent, /Depositor/);
 assert.ok(calls.includes('pool') && calls.includes('balanceOf'));
 assert.equal(app.window.document.getElementById('chainFund').disabled, true);
 console.log('Passed App route and frontend contract reads with mock RPC.');
} finally {
 app.window.close();
}

const chartless = new JSDOM(fs.readFileSync('web/index.html', 'utf8'), {
 runScripts: 'outside-only', url: 'https://rangemandate.test/playground/',
});
try {
 chartless.window.document.getElementById('chart').remove();
 chartless.window.eval(bundled.outputFiles[0].text);
 assert.equal(chartless.window.document.getElementById('status').textContent, 'In range');
} finally {
 chartless.window.close();
}
