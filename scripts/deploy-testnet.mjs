import fs from 'node:fs';
import assert from 'node:assert/strict';
import {
  Wallet, JsonRpcProvider, ContractFactory, Contract, AbiCoder, concat,
  keccak256, getCreate2Address, zeroPadValue, toBeHex, parseUnits,
} from 'ethers';

const RPC_URL = process.env.UNICHAIN_SEPOLIA_RPC_URL || 'https://sepolia.unichain.org';
const MANAGER = '0x00b036b58a818b1bc34d502d3fe730db729e62ac';
const WETH = '0x4200000000000000000000000000000000000006';
const USDC = '0x31d0220469e10c4e71834a79b1f276d740d3768f';
const EXPLORER = 'https://sepolia.uniscan.xyz';
const key = process.env.TESTNET_DEPLOYER_KEY;
if (!key) throw new Error('Set TESTNET_DEPLOYER_KEY to a fresh, testnet-only private key. Never commit it.');
if (!/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error('TESTNET_DEPLOYER_KEY must be a 32-byte hex private key.');

const provider = new JsonRpcProvider(RPC_URL, 1301, { cacheTimeout: -1, batchMaxCount: 1 });
const network = await provider.getNetwork();
assert.equal(network.chainId, 1301n, 'RPC must be Unichain Sepolia (chain ID 1301)');
const owner = new Wallet(key, provider);
const balance = await provider.getBalance(owner.address);
assert.ok(balance > 0n, `Fund ${owner.address} with Unichain Sepolia ETH before deploying`);
for (const [name,address] of [['PoolManager',MANAGER],['WETH',WETH],['USDC',USDC]]) {
  assert.notEqual(await provider.getCode(address), '0x', `${name} has no code at ${address}`);
}

const compiled = JSON.parse(fs.readFileSync('artifacts/contracts.json', 'utf8'));
const artifact = (file, name) => compiled[file][name];
async function deploy(file, name, args = []) {
  const a = artifact(file, name);
  const contract = await new ContractFactory(a.abi, a.evm.bytecode.object, owner).deploy(...args);
  await contract.waitForDeployment();
  console.log(`${name}: ${contract.target}`);
  return contract;
}
const factory = await deploy('contracts/src/MandateFactory.sol', 'MandateFactory');
const tokenAddresses = [WETH, USDC].sort((a,b) => a.toLowerCase().localeCompare(b.toLowerCase()));
const hookArtifact = artifact('contracts/src/RangeMandateHook.sol', 'RangeMandateHook');
const initCode = concat([
  `0x${hookArtifact.evm.bytecode.object}`,
  AbiCoder.defaultAbiCoder().encode(['address','int24','int24','int24'], [MANAGER,-900,900,240]),
]);
const initHash = keccak256(initCode);
let salt, predictedHook;
for (let i = 0; i < 1_000_000; i++) {
  salt = zeroPadValue(toBeHex(i), 32);
  predictedHook = getCreate2Address(factory.target, salt, initHash);
  if ((BigInt(predictedHook) & 0x3fffn) === 0x0800n) break;
  if (i === 999_999) throw new Error('Could not mine a hook address with the required v4 permission bits');
}
const config = [MANAGER, tokenAddresses[0], tokenAddresses[1], owner.address, -900, 900, 240, 60, 3000, 60, 2n ** 96n];
const tx = await factory.create(salt, config, { gasLimit: 12_000_000 });
const receipt = await tx.wait();
assert.equal(receipt.status, 1, 'Factory transaction reverted');
const event = receipt.logs.map(log => { try { return factory.interface.parseLog(log); } catch { return null; } }).find(log => log?.name === 'VaultCreated');
assert.ok(event, 'VaultCreated event missing');
const vaultAddress = event.args.vault;
const hookAddress = event.args.hook;
assert.equal(hookAddress.toLowerCase(), predictedHook.toLowerCase(), 'Factory hook differs from CREATE2 prediction');
const vaultAbi = artifact('contracts/src/MandateVault.sol','MandateVault').abi;
const vault = new Contract(vaultAddress, vaultAbi, owner);
assert.equal((await vault.depositor()).toLowerCase(), owner.address.toLowerCase());
assert.equal((await vault.curator()).toLowerCase(), owner.address.toLowerCase());
assert.equal((await vault.mandate()).toLowerCase(), hookAddress.toLowerCase());
assert.equal((await vault.manager()).toLowerCase(), MANAGER.toLowerCase());
assert.equal((await vault.pool()).hooks.toLowerCase(), hookAddress.toLowerCase());
for (const [name,address] of [['factory',factory.target],['hook',hookAddress],['vault',vaultAddress]]) {
  assert.notEqual(await provider.getCode(address), '0x', `${name} deployment code missing`);
}
const report = {
  network: 'Unichain Sepolia', chainId: 1301, rpcUrl: RPC_URL,
  explorer: EXPLORER, poolManager: MANAGER, factory: factory.target,
  hook: hookAddress, vault: vaultAddress, token0: tokenAddresses[0], token1: tokenAddresses[1],
  tokenNames: tokenAddresses.map(a => a.toLowerCase() === WETH.toLowerCase() ? 'WETH' : 'USDC'),
  depositor: owner.address, curator: owner.address, createTransaction: receipt.hash,
  pool: { fee: 3000, tickSpacing: 60, initialSqrtPriceX96: (2n ** 96n).toString() },
  mandate: { minimumTick: -900, maximumTick: 900, minimumWidth: 240, cooldownSeconds: 60 },
};
fs.mkdirSync('artifacts', { recursive: true });
fs.writeFileSync('artifacts/unichain-sepolia.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, links: { vault: `${EXPLORER}/address/${vaultAddress}`, transaction: `${EXPLORER}/tx/${receipt.hash}` } }, null, 2));

if (process.env.RUN_TESTNET_SMOKE !== '1') {
  console.log('Deployment verified. Set RUN_TESTNET_SMOKE=1 on a funded test-only deployer to fund, add liquidity, and withdraw as an on-chain smoke test.');
  await provider.destroy();
  process.exit(0);
}

// This smoke path uses only the deployer’s test tokens and fully withdraws them at completion.
const erc20Abi = ['function approve(address,uint256) returns(bool)','function balanceOf(address) view returns(uint256)','function decimals() view returns(uint8)'];
const token0 = new Contract(tokenAddresses[0], erc20Abi, owner);
const token1 = new Contract(tokenAddresses[1], erc20Abi, owner);
const [decimals0,decimals1] = await Promise.all([token0.decimals(),token1.decimals()]);
const amount0 = parseUnits(process.env.SMOKE_AMOUNT0 || '0.0001', decimals0);
const amount1 = parseUnits(process.env.SMOKE_AMOUNT1 || '0.1', decimals1);
for (const [token,amount] of [[token0,amount0],[token1,amount1]]) {
  assert.ok(await token.balanceOf(owner.address) >= amount, `Insufficient balance for smoke test token ${token.target}`);
  await (await token.approve(vaultAddress, amount)).wait();
}
await (await vault.fund(amount0, amount1)).wait();
const now = (await provider.getBlock('latest')).timestamp;
await (await vault.rebalance(-300, 300, 1_000_000n, amount0, amount1, now + 600, { gasLimit: 4_000_000 })).wait();
assert.equal(await vault.lowerTick(), -300n);
await (await vault.withdrawAll({ gasLimit: 4_000_000 })).wait();
assert.equal(await vault.liquidity(), 0n);
for (const address of tokenAddresses) {
  assert.equal(await new Contract(address, erc20Abi, provider).balanceOf(vaultAddress), 0n, `Residual token balance in vault: ${address}`);
}
report.smokeTest = 'funded, added liquidity, withdrew; vault token balances are zero';
fs.writeFileSync('artifacts/unichain-sepolia.json', JSON.stringify(report, null, 2));
console.log('PASS testnet smoke: fund, rebalance, withdraw; no token balances remain in vault.');
await provider.destroy();
