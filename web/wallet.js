import {
 BrowserProvider, JsonRpcProvider, Contract, formatUnits, parseUnits,
 getAddress, getCreate2Address, randomBytes, hexlify,
} from 'ethers';

const chain = {
 chainId: '0x515', chainName: 'Unichain Sepolia',
 rpcUrls: ['https://sepolia.unichain.org'],
 nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
 blockExplorerUrls: ['https://sepolia.uniscan.xyz'],
};
const factoryAddress = '0xcda7Ed6C456bE32F13CbD6100FA49C83a5e5Ec2d';
const manager = '0x00b036b58a818b1bc34d502d3fe730db729e62ac';
const usdc = '0x31d0220469e10c4e71834a79b1f276d740d3768f';
const weth = '0x4200000000000000000000000000000000000006';
// Hash of the deployed factory's hook init code with the demo mandate constructor arguments.
const hookInitHash = '0x461dfa97ee23dce4d7822a56ee858affaf546f68cf857a6a33de99eda24c14b7';
const factoryAbi = [
 'function create(bytes32 salt,(address manager,address token0,address token1,address curator,int24 lower,int24 upper,int24 width,int24 spacing,uint24 fee,uint256 cooldown,uint160 sqrtPriceX96) config) returns(address vault,address hook)',
 'event VaultCreated(address indexed vault,address indexed hook,address indexed depositor)',
];
const vaultAbi = [
 'function depositor() view returns(address)', 'function curator() view returns(address)',
 'function manager() view returns(address)', 'function liquidity() view returns(uint128)',
 'function lowerTick() view returns(int24)', 'function upperTick() view returns(int24)',
 'function nextRebalance() view returns(uint256)',
 'function pool() view returns(address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks)',
 'function fund(uint256,uint256)', 'function rebalance(int24,int24,uint128,uint256,uint256,uint256)',
 'function withdrawAll()', 'error CooldownActive()', 'error ExcessiveSpend()', 'error InvalidLiquidity()',
 'error OutsideMandate()', 'error InvalidRange()', 'error RangeTooNarrow()',
];
const tokenAbi = [
 'function symbol() view returns(string)', 'function decimals() view returns(uint8)',
 'function balanceOf(address) view returns(uint256)', 'function allowance(address,address) view returns(uint256)',
 'function approve(address,uint256) returns(bool)', 'function deposit() payable',
];
const el = id => document.getElementById(id);
const rpc = new JsonRpcProvider(chain.rpcUrls[0], 1301, {batchMaxCount: 1});
const storageKey = 'rangemandate:1301:vault';
let account, loaded, loading = 0, session = 0, busy = false;
let networkReady = false;
let walletBalanceRequest = 0;
const example = '0x6119aeeC4c1684F0281DF1B260307923b8B88f0B';
const exampleHash = '0xa8b8290ef0439265064701ac7684cb0f9f77645e259e895094770e7c5c61cd01';
const tokens = [usdc, weth].map(address => new Contract(address, tokenAbi, rpc));
const decimals = [6, 18];

async function refreshBalances() {
 const request = ++walletBalanceRequest;
 const node = el('walletBalances');
 if (!networkReady) {
  node.textContent = account ? 'Switch to Unichain Sepolia to see balances.' : 'Connect a wallet to see your test token balances.';
  return;
 }
 const owner = account;
 node.textContent = 'Reading test token balances…';
 try {
  const [eth, usd, wrapped] = await Promise.all([rpc.getBalance(owner), ...tokens.map(token => token.balanceOf(owner))]);
  if (request === walletBalanceRequest) {
   node.textContent = formatUnits(eth, 18) + ' ETH\n' + formatUnits(usd, 6) + ' USDC\n' + formatUnits(wrapped, 18) + ' WETH';
  }
 } catch {
  if (request === walletBalanceRequest) node.textContent = 'Wallet balances unavailable. Load or refresh your vault to retry.';
 }
}
const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

function syncButtons() {
 el('connect').disabled = busy;
 el('loadVault').disabled = busy;
 el('createVault').disabled = busy || !networkReady;
 el('wrap').disabled = busy || !networkReady;
 el('chainFund').disabled = el('chainWithdraw').disabled = busy || !networkReady || !same(account, loaded?.depositor);
 el('chainRebalance').disabled = busy || !networkReady || !same(account, loaded?.curator);
 el('vaultAccess').textContent = !networkReady ? 'Connect a wallet on Unichain Sepolia to check your permissions.'
  : !loaded ? 'Load a verified vault to manage it.'
  : same(account, loaded.depositor) && same(account, loaded.curator) ? 'You are the depositor and curator.'
  : same(account, loaded.depositor) ? 'Depositor access: fund or withdraw.'
  : same(account, loaded.curator) ? 'Curator access: place or rebalance liquidity.'
  : 'Read-only access. Create your own vault to try the full workflow.';
}

function status(id, text, hash) {
 const node = el(id);
 node.textContent = text;
 if (hash) {
  const link = document.createElement('a');
  link.href = chain.blockExplorerUrls[0] + '/tx/' + hash;
  link.textContent = ' View transaction ↗';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  node.append(link);
 }
}

const revertMessages = {
 CooldownActive: 'The cooldown is still active. Check the next rebalance time in the vault overview.',
 ExcessiveSpend: 'The position would exceed a token spend limit. Reduce liquidity or review your limits.',
 InvalidLiquidity: 'Check the liquidity amount and try again with a fresh transaction.',
 OutsideMandate: 'The range must stay within the vault mandate.',
 InvalidRange: 'Check tick order and alignment to tick spacing.',
 RangeTooNarrow: 'The range must be at least 240 ticks wide.',
};

async function perform(id, action) {
 if (busy) return;
 busy = true;
 syncButtons();
 try {
  await action();
 } catch (error) {
  const confirmedLink = el(id).querySelector('a');
  el(id).textContent = (error.code === 'ACTION_REJECTED' || error.code === 4001)
   ? 'Request canceled in your wallet.'
   : (revertMessages[error.revert?.name] ?? error.shortMessage ?? error.message);
  if (confirmedLink) el(id).append(confirmedLink);
 } finally {
  busy = false;
  syncButtons();
 }
}

async function refreshWallet() {
 const current = ++session;
 const wallet = window.ethereum;
 if (!wallet) return;
 const [accounts, network] = await Promise.all([
  wallet.request({method: 'eth_accounts'}), wallet.request({method: 'eth_chainId'}),
 ]);
 if (current !== session) return;
 account = accounts[0];
 networkReady = !!account && BigInt(network) === 1301n;
 el('connect').textContent = networkReady ? account.slice(0, 6) + '…' + account.slice(-4)
  : account ? 'Switch to Unichain' : 'Connect wallet';
 el('walletStatus').textContent = networkReady ? 'Connected to Unichain Sepolia · ' + account : '';
 syncButtons();
 void refreshBalances();
}

async function signerFor(expected) {
 const wallet = window.ethereum;
 const [accounts, network] = await Promise.all([
  wallet.request({method: 'eth_accounts'}), wallet.request({method: 'eth_chainId'}),
 ]);
 if (BigInt(network) !== 1301n || !same(accounts[0], expected)) {
  throw new Error('Wallet account or network changed. Reconnect and try again.');
 }
 return new BrowserProvider(wallet, 1301).getSigner(expected);
}

el('connect').onclick = () => perform('walletStatus', async () => {
 const wallet = window.ethereum;
 if (!wallet) throw new Error('Open this app in a browser with an Ethereum wallet.');
 await wallet.request({method: 'eth_requestAccounts'});
 if (BigInt(await wallet.request({method: 'eth_chainId'})) !== 1301n) {
  try {
   await wallet.request({method: 'wallet_switchEthereumChain', params: [{chainId: chain.chainId}]});
  } catch (error) {
   if (error.code !== 4902) throw error;
   await wallet.request({method: 'wallet_addEthereumChain', params: [chain]});
   await wallet.request({method: 'wallet_switchEthereumChain', params: [{chainId: chain.chainId}]});
  }
 }
 await refreshWallet();
});

async function loadVault() {
 const request = ++loading;
 loaded = undefined;
 syncButtons();
 el('chainState').textContent = 'Loading vault…';
 try {
  const address = getAddress(el('vaultAddress').value.trim());
  const vault = new Contract(address, vaultAbi, rpc);
  const [depositor, curator, pool, liquidity, lower, upper, next, actualManager] = await Promise.all([
   vault.depositor(), vault.curator(), vault.pool(), vault.liquidity(),
   vault.lowerTick(), vault.upperTick(), vault.nextRebalance(), vault.manager(),
  ]);
  if (!same(actualManager, manager) || !same(pool.currency0, usdc) || !same(pool.currency1, weth)) {
   throw new Error('Select a RangeMandate USDC/WETH vault on Unichain Sepolia.');
  }
  // Only enable transactions for vaults emitted by the deployed factory.
  const factory = new Contract(factoryAddress, factoryAbi, rpc);
  const known = localStorage.getItem(storageKey + ':tx:' + address);
  const imported = el('creationHash').value.trim();
  if (imported && !/^0x[0-9a-f]{64}$/i.test(imported)) throw new Error('Enter a valid vault creation transaction hash.');
  const hash = imported || (same(address, example) ? exampleHash : known);
  let verified = false;
  if (hash) {
   const receipt = await rpc.getTransactionReceipt(hash);
   verified = receipt?.logs.some(log => same(log.address, factoryAddress) &&
    same(factory.interface.parseLog(log)?.args.vault, address)) ?? false;
  }
  if (imported && !verified) throw new Error('That transaction did not create this vault through the RangeMandate factory.');
  if (imported) localStorage.setItem(storageKey + ':tx:' + address, imported);
  const balances = await Promise.all(tokens.map(token => token.balanceOf(address)));
  if (request !== loading) return;
  if (verified) loaded = {address, depositor, curator, tokens, decimals, vault};
  el('vaultExplorer').href = chain.blockExplorerUrls[0] + '/address/' + address;
  void refreshBalances();
  el('token0Name').textContent = 'USDC';
  el('token1Name').textContent = 'WETH';
  el('chainState').textContent = [
   'Depositor  ' + depositor, 'Curator    ' + curator,
   'Idle       ' + formatUnits(balances[0], 6) + ' USDC / ' + formatUnits(balances[1], 18) + ' WETH',
   'Position   ' + (liquidity ? lower + ' to ' + upper + ' · ' + liquidity + ' liquidity units' : 'None'),
   'Next rebalance  ' + (next ? new Date(Number(next) * 1000).toLocaleString() : 'Available now'),
   verified ? 'Verified factory vault' : 'Read only · factory creation transaction required',
  ].join('\n');
 } catch (error) {
  if (request === loading) el('chainState').textContent = 'Vault load failed. Check the address and try again.';
  throw error;
 } finally {
  syncButtons();
 }
}

function openVault() {
 void perform('chainMessage', loadVault);
}
el('loadVault').onclick = openVault;
el('vaultAddress').oninput = () => {
 el('creationHash').value = '';
 ++loading;
 loaded = undefined;
 el('chainState').textContent = 'Load the vault to view its state.';
 syncButtons();
};
document.addEventListener('open-vault-app', openVault);

async function confirm(id, transaction, label) {
 const tx = await transaction;
 status(id, label + ' submitted.', tx.hash);
 const receipt = await tx.wait();
 status(id, label + ' confirmed.', receipt.hash);
 return receipt;
}

el('createVault').onclick = () => perform('chainMessage', async () => {
 const owner = account;
 status('chainMessage', 'Finding a hook address…');
 let salt;
 for (let i = 0; i < 500_000; i++) {
  const candidate = hexlify(randomBytes(32));
  if ((BigInt(getCreate2Address(factoryAddress, candidate, hookInitHash)) & 0x3fffn) === 0x0800n) {
   salt = candidate;
   break;
  }
  if (i % 256 === 0) await new Promise(resolve => setTimeout(resolve, 0));
 }
 if (!salt) throw new Error('Could not find a hook address. Try again.');
 const factory = new Contract(factoryAddress, factoryAbi, await signerFor(owner));
 const config = [manager, usdc, weth, owner, -900, 900, 240, 60, 3000, 60, 2n ** 96n];
 const receipt = await confirm('chainMessage', factory.create(salt, config), 'Vault creation');
 const event = receipt.logs.filter(log => same(log.address, factoryAddress))
  .map(log => factory.interface.parseLog(log)).find(log => log?.name === 'VaultCreated');
 if (!event) throw new Error('VaultCreated event missing. Check the transaction in the explorer.');
 const address = event.args.vault;
 localStorage.setItem(storageKey, address);
 localStorage.setItem(storageKey + ':tx:' + address, receipt.hash);
 el('vaultAddress').value = address;
 el('creationHash').value = '';
 await loadVault();
});

el('wrap').onclick = () => perform('faucetStatus', async () => {
 const value = parseUnits(el('wrapAmount').value, 18);
 if (value <= 0n) throw new Error('Enter a positive ETH amount.');
 const token = new Contract(weth, tokenAbi, await signerFor(account));
 await confirm('faucetStatus', token.deposit({value}), 'ETH wrap');
 void refreshBalances();
});

el('chainFund').onclick = () => perform('chainMessage', async () => {
 const {address, tokens, decimals, vault} = loaded;
 const owner = account;
 const amounts = ['chainAmount0', 'chainAmount1'].map((id, i) => parseUnits(el(id).value || '0', decimals[i]));
 if (amounts.some(amount => amount < 0n) || amounts.every(amount => amount === 0n)) {
  throw new Error('Enter a positive funding amount for at least one token.');
 }
 const balances = await Promise.all(tokens.map(token => token.balanceOf(owner)));
 if (amounts.some((amount, i) => amount > balances[i])) throw new Error('Insufficient test tokens. Visit the Faucet.');
 for (const [i, token] of tokens.entries()) {
  if (amounts[i] > await token.allowance(owner, address)) {
   await confirm('chainMessage', token.connect(await signerFor(owner)).approve(address, amounts[i]), (i === 0 ? 'USDC' : 'WETH') + ' approval');
  }
 }
 await confirm('chainMessage', vault.connect(await signerFor(owner)).fund(...amounts), 'Funding');
 await loadVault();
});

el('chainRebalance').onclick = () => perform('chainMessage', async () => {
 const {vault, decimals} = loaded;
 const owner = account;
 const lower = Number(el('chainLower').value);
 const upper = Number(el('chainUpper').value);
 if (!Number.isInteger(lower) || !Number.isInteger(upper) || lower % 60 || upper % 60 ||
  lower < -900 || upper > 900 || upper - lower < 240) {
  throw new Error('Choose ticks within −900 to +900, aligned to 60 and at least 240 ticks apart.');
 }
 const liquidity = el('chainLiquidity').value.trim();
 if (!/^\d{1,39}$/.test(liquidity)) throw new Error('Enter liquidity as a positive whole number.');
 const amount = BigInt(liquidity);
 if (amount >= 2n ** 128n) throw new Error('Liquidity exceeds the contract limit.');
 status('chainMessage', 'Checking your range and spend limits on-chain…');
 const limits = ['max0', 'max1'].map((id, i) => parseUnits(el(id).value || '0', decimals[i]));
 if (amount <= 0n || limits.some(limit => limit < 0n)) throw new Error('Enter positive liquidity and nonnegative spend limits.');
 const block = await rpc.getBlock('latest');
 const contract = vault.connect(await signerFor(owner));
 const args = [lower, upper, amount, ...limits, block.timestamp + 600];
 await contract.rebalance.staticCall(...args);
 await signerFor(owner);
 await confirm('chainMessage', contract.rebalance(...args), 'Rebalance');
 await loadVault();
});

el('chainWithdraw').onclick = () => perform('chainMessage', async () => {
 const contract = loaded.vault.connect(await signerFor(account));
 await confirm('chainMessage', contract.withdrawAll(), 'Withdrawal');
 await loadVault();
});

for (const event of ['accountsChanged', 'chainChanged', 'disconnect']) {
 window.ethereum?.on?.(event, () => {
  account = undefined;
  networkReady = false;
  syncButtons();
  refreshWallet().catch(() => status('walletStatus', 'Wallet disconnected.'));
 });
}
const saved = localStorage.getItem(storageKey);
if (saved) el('vaultAddress').value = saved;
refreshWallet().catch(() => status('walletStatus', 'Unable to read wallet connection.'));
