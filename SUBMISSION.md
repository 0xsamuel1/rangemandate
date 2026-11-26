# RangeMandate

## Description
RangeMandate is a Uniswap v4 hook and vault that enables curator-led liquidity management under immutable rules. The hook verifies permitted tick boundaries and minimum range width whenever the vault adds liquidity. The vault restricts rebalancing to its curator and enforces a cooldown, deadline and maximum net token spend. Rebalancing removes and adds liquidity atomically, so a failed operation preserves the previous position. The depositor can exit independently of curator cooldown.

## Theme
Active Management & Curation. The curator actively manages a concentrated-liquidity position, with placement constraints enforced in the pool lifecycle.

## Demonstration
1. Open the market playground and move the reference price outside the original range.
2. Propose an excessively narrow range. Show the rejection and retained position.
3. Propose a valid range and simulate a successful rebalance.
4. Try another rebalance before cooldown, then advance the demo clock.
5. Compare sustained rise, reversal and sideways replay scenarios. Explain the displayed assumptions.
6. Run npm run test:integration to demonstrate real PoolManager deployment, CREATE2 hook permissions, funding, rebalance rejection, settlement rollback and withdrawal.
7. If a persistent vault has been deployed, connect a wallet in the on-chain panel, load its address and perform the corresponding role-authorized actions.

## Technical contribution
A factory deploys and binds a vault-specific hook and vault atomically. The beforeAddLiquidity hook checks the sender against its bound vault and enforces the immutable placement mandate. The vault settles token deltas inside a PoolManager unlock callback, restricting asset withdrawal to the depositor.

## Current scope
Single depositor and one curator per vault. Local-chain integration is implemented and tested. The dashboard's playground and replay are simulations. Wallet operations require a separately deployed vault. Source: https://github.com/0xsamuel1/rangemandate. A persistent testnet deployment and explorer links are pending.
