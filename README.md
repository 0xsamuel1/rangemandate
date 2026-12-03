# RangeMandate

Uniswap v4 liquidity management with an immutable on-chain mandate. A depositor delegates range placement to a curator while the hook enforces permitted ticks and minimum range width. A vault enforces curator authorization, a cooldown, deadlines and maximum net token spend.

## Run the dashboard

Requires Node.js 22+ and npm. The integration runner currently supports Linux x86-64 through the bundled Anvil package.

```sh
npm ci
npm run dev
```

Open http://localhost:5173 and select **Launch app**. The app loads the deployed example vault on Unichain Sepolia. Connect an injected wallet and select **Create my vault** to become depositor and curator of a new vault. The browser remembers the last vault it created.

Use the **Faucet** route to claim testnet ETH and USDC through external providers and wrap some test ETH into WETH. In the app, fund the vault, set a range and maximum token spend, submit a rebalance, then withdraw. Token amounts are in display units and liquidity is entered in raw protocol units. The **Playground** route contains the simulation and replay.

## Verify the contracts

```sh
npm test
npm run test:integration
```

The integration command compiles the project, starts a temporary local Anvil chain, deploys the real Uniswap v4 PoolManager, mines a valid CREATE2 hook address, deploys the factory/hook/vault and initializes a pool. It then funds the vault, places liquidity, checks failed operations, performs a valid rebalance, and withdraws during cooldown. The temporary node stops after the test. Its addresses are written to artifacts/local-deployment.json as a test receipt and are not persistent deployments.

Checks cover hook range validation, immutable binding, access controls, cooldown, failed settlement retaining the old position, and complete token withdrawal. Dashboard tests cover simulated funding, withdrawal, range rejection and price movements. Replay tests cover flat-price capital conservation and explicit fee assumptions.

## Structure

- contracts/src/RangeMandateHook.sol — PoolManager-authenticated placement checks and one-time vault binding.
- contracts/src/MandateVault.sol — single-depositor custody and atomic remove/add/settle rebalancing.
- contracts/src/MandateFactory.sol — deploy hook, verify address flags, deploy vault, bind and initialize in one transaction.
- contracts/test/IntegrationSupport.sol — demo ERC20s and real PoolManager compilation entrypoint.
- scripts/integration.mjs — reproducible real PoolManager integration run.
- web/ — dashboard, wallet interface and educational replay model.

## Mandate and deployment

The demo mandate allows ticks −900 to +900, a minimum width of 240, tick spacing 60 and a 60-second cooldown. Rebalance removal and addition share one PoolManager unlock. A failure rolls back both changes. The depositor can withdraw independently of curator cooldown. The curator has no asset transfer function.

MandateFactory.create accepts a CREATE2 salt and Config. Mine the hook address from the factory address, RangeMandateHook creation code and constructor arguments. Its bottom 14 address bits must equal 0x0800. The factory checks that value, binds the new vault and initializes its dedicated pool atomically. Sort the two ERC20 addresses ascending. Native ETH is unsupported, use WETH. The deployment is permissionless and the caller becomes depositor.

### Unichain Sepolia deployment

The testnet script uses Unichain Sepolia (chain ID 1301), its official v4 PoolManager, WETH and Circle USDC test token. The initialized pool is a 0.30% fee pool with tick spacing 60 and a starting price of 1:1 in raw token units; this is a mechanics demo, not a market-priced WETH/USDC pool. The deployed hook and vault are dedicated to this pool.

1. Install dependencies with `npm ci` and make sure `npm test` and `npm run test:integration` pass.
2. Create a fresh testnet-only wallet. Keep its private key out of chat, source control, logs and screenshots. Add Unichain Sepolia ETH and test WETH plus Circle test USDC to it. Configure the key in your shell as `TESTNET_DEPLOYER_KEY` (or copy `.env.example` to `.env` and load it with your preferred environment loader; the scripts do not automatically read `.env`).
3. Run `npm run deploy:testnet`. It compiles, checks chain ID and official contract code, deploys the factory, computes a CREATE2 salt with the required hook permission bits, creates the vault and writes `artifacts/unichain-sepolia.json`. This deploy call costs testnet ETH.
4. Run `npm run verify:testnet` to read the report and confirm deployed code, roles, manager, tokens and pool configuration against chain state.
5. To run an end-to-end token flow, set `RUN_TESTNET_SMOKE=1` and run `npm run deploy:testnet` with a wallet holding the configured smoke amounts. The script deploys a fresh test vault, approves and funds it, places liquidity, withdraws, and checks that vault liquidity and token balances are zero. It does not reuse an existing vault.

The script accepts `UNICHAIN_SEPOLIA_RPC_URL` to override the public RPC and `SMOKE_AMOUNT0` / `SMOKE_AMOUNT1` to set smoke funding in token units. The public RPC may be rate limited. Do not use a mainnet key or assets.

## Replay assumptions

The educational model starts with $10,000, ±6% ranges, $5,000 assumed volume for each active step, a 0.3% fee and $2 per rebalance. It uses concentrated-liquidity inventory equations and assumes frictionless inventory conversion when recentering. It excludes competing LPs, slippage and market impact. Replay values are hypothetical and are separate from real contract balances. The playground's ticks are normalized around $3,000 and do not represent an actual ETH/USDC pool's token decimals.

## Submission status and limits

Implemented: hook, single-depositor vault, atomic factory, real PoolManager integration checks, interactive dashboard, educational comparison and wallet transaction interface.

Pending: persistent testnet deployment and verified explorer links, published GitHub repository, multi-depositor share accounting and production security review. The dashboard has passed DOM flow tests and browser checks for acceptance and cooldown rejection. The wallet panel has not completed a browser-wallet end-to-end transaction test. The real PoolManager integration uses the same vault operations through ethers.

This prototype has no oracle-based loss limit. The authorized curator can select allowed ranges that lose value. Maximum-spend parameters constrain net token spend and do not establish a price or NAV protection. Rebalancing performs no inventory swap, so idle balances can remain and constrain liquidity placement. There is no claim of principal protection or improved returns. Use test tokens only.
