import fs from 'node:fs';
import assert from 'node:assert/strict';
import { JsonRpcProvider, Contract } from 'ethers';

const path = process.env.DEPLOYMENT_FILE || 'artifacts/unichain-sepolia.json';
const report = JSON.parse(fs.readFileSync(path, 'utf8'));
assert.equal(report.chainId, 1301, 'Deployment report is not for Unichain Sepolia');
const provider = new JsonRpcProvider(process.env.UNICHAIN_SEPOLIA_RPC_URL || report.rpcUrl || 'https://sepolia.unichain.org', 1301, { cacheTimeout: -1 });
assert.equal((await provider.getNetwork()).chainId, 1301n);
const abi = [
  'function manager() view returns(address)', 'function mandate() view returns(address)',
  'function depositor() view returns(address)', 'function curator() view returns(address)',
  'function liquidity() view returns(uint128)', 'function lowerTick() view returns(int24)',
  'function upperTick() view returns(int24)', 'function nextRebalance() view returns(uint256)',
  'function pool() view returns(address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks)',
];
for (const [name,address] of Object.entries({poolManager:report.poolManager,factory:report.factory,hook:report.hook,vault:report.vault,token0:report.token0,token1:report.token1})) {
  assert.notEqual(await provider.getCode(address), '0x', `${name} has no deployed code: ${address}`);
}
const vault = new Contract(report.vault, abi, provider);
const [manager,hook,depositor,curator,pool,liquidity,lower,upper,next] = await Promise.all([
  vault.manager(),vault.mandate(),vault.depositor(),vault.curator(),vault.pool(),vault.liquidity(),vault.lowerTick(),vault.upperTick(),vault.nextRebalance(),
]);
assert.equal(manager.toLowerCase(), report.poolManager.toLowerCase());
assert.equal(hook.toLowerCase(), report.hook.toLowerCase());
assert.equal(depositor.toLowerCase(), report.depositor.toLowerCase());
assert.equal(curator.toLowerCase(), report.curator.toLowerCase());
assert.equal(pool.currency0.toLowerCase(), report.token0.toLowerCase());
assert.equal(pool.currency1.toLowerCase(), report.token1.toLowerCase());
assert.equal(pool.hooks.toLowerCase(), report.hook.toLowerCase());
console.log(JSON.stringify({
  status: 'PASS', network: 'Unichain Sepolia', chainId: 1301,
  vault: report.vault, hook: report.hook, manager,
  depositor, curator, tokens: [pool.currency0,pool.currency1],
  fee: pool.fee.toString(), tickSpacing: pool.tickSpacing.toString(),
  liquidity: liquidity.toString(), range: [lower.toString(),upper.toString()],
  nextRebalance: next.toString(),
  explorer: `https://sepolia.uniscan.xyz/address/${report.vault}`,
}, null, 2));
await provider.destroy();
