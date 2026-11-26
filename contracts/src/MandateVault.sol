// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {ModifyLiquidityParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {BalanceDelta, BalanceDeltaLibrary} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {RangeMandateHook} from "./RangeMandateHook.sol";

/// @notice Single-depositor prototype. Curator can place liquidity but cannot withdraw assets.
contract MandateVault is IUnlockCallback, ReentrancyGuard {
    using SafeERC20 for IERC20;
    using BalanceDeltaLibrary for BalanceDelta;
    error Unauthorized();
    error InvalidConfiguration();
    error CooldownActive();
    error InvalidLiquidity();
    error ExcessiveSpend();

    IPoolManager public immutable manager;
    RangeMandateHook public immutable mandate;
    address public immutable depositor;
    address public immutable curator;
    uint256 public immutable cooldown;
    PoolKey public pool;
    int24 public lowerTick;
    int24 public upperTick;
    uint128 public liquidity;
    uint256 public nextRebalance;
    bool private callbackExpected;
    event Funded(uint256 amount0, uint256 amount1);
    event Rebalanced(int24 lower, int24 upper, uint128 liquidity);
    event Withdrawn(uint256 amount0, uint256 amount1);

    constructor(IPoolManager manager_, RangeMandateHook mandate_, PoolKey memory pool_, address depositor_, address curator_, uint256 cooldown_) {
        if (depositor_ == address(0) || curator_ == address(0) || address(manager_) != address(mandate_.manager()) || address(pool_.hooks) != address(mandate_) || Currency.unwrap(pool_.currency0) == address(0) || Currency.unwrap(pool_.currency0) >= Currency.unwrap(pool_.currency1) || pool_.tickSpacing <= 0) revert InvalidConfiguration();
        manager = manager_;
        mandate = mandate_;
        pool = pool_;
        depositor = depositor_;
        curator = curator_;
        cooldown = cooldown_;
    }

    function fund(uint256 amount0, uint256 amount1) external nonReentrant {
        if (msg.sender != depositor) revert Unauthorized();
        IERC20(Currency.unwrap(pool.currency0)).safeTransferFrom(msg.sender, address(this), amount0);
        IERC20(Currency.unwrap(pool.currency1)).safeTransferFrom(msg.sender, address(this), amount1);
        emit Funded(amount0, amount1);
    }

    function rebalance(int24 lower, int24 upper, uint128 amount, uint256 maxSpend0, uint256 maxSpend1, uint256 deadline) external nonReentrant {
        if (msg.sender != curator) revert Unauthorized();
        if (block.timestamp > deadline || amount == 0) revert InvalidLiquidity();
        if (block.timestamp < nextRebalance) revert CooldownActive();
        mandate.validateRange(lower, upper, pool.tickSpacing);
        callbackExpected = true;
        manager.unlock(abi.encode(false, lower, upper, amount, maxSpend0, maxSpend1));
        callbackExpected = false;
        nextRebalance = block.timestamp + cooldown;
        emit Rebalanced(lower, upper, amount);
    }

    function withdrawAll() external nonReentrant {
        if (msg.sender != depositor) revert Unauthorized();
        callbackExpected = true;
        manager.unlock(abi.encode(true, int24(0), int24(0), uint128(0), uint256(0), uint256(0)));
        callbackExpected = false;
        IERC20 token0 = IERC20(Currency.unwrap(pool.currency0));
        IERC20 token1 = IERC20(Currency.unwrap(pool.currency1));
        uint256 amount0 = token0.balanceOf(address(this));
        uint256 amount1 = token1.balanceOf(address(this));
        token0.safeTransfer(depositor, amount0);
        token1.safeTransfer(depositor, amount1);
        emit Withdrawn(amount0, amount1);
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(manager) || !callbackExpected) revert Unauthorized();
        callbackExpected = false;
        (bool exit, int24 lower, int24 upper, uint128 amount, uint256 max0, uint256 max1) = abi.decode(data, (bool, int24, int24, uint128, uint256, uint256));
        PoolKey memory key = pool;
        int256 delta0;
        int256 delta1;
        if (liquidity > 0) {
            (BalanceDelta removed,) = manager.modifyLiquidity(key, ModifyLiquidityParams(lowerTick, upperTick, -int256(uint256(liquidity)), bytes32(0)), "");
            delta0 = removed.amount0();
            delta1 = removed.amount1();
        }
        if (!exit) {
            (BalanceDelta added,) = manager.modifyLiquidity(key, ModifyLiquidityParams(lower, upper, int256(uint256(amount)), bytes32(0)), "");
            delta0 += added.amount0();
            delta1 += added.amount1();
        }
        _settle(key.currency0, delta0, max0);
        _settle(key.currency1, delta1, max1);
        lowerTick = lower;
        upperTick = upper;
        liquidity = amount;
        return "";
    }

    function _settle(Currency currency, int256 delta, uint256 maxSpend) private {
        if (delta < 0) {
            uint256 owed = uint256(-delta);
            if (owed > maxSpend) revert ExcessiveSpend();
            manager.sync(currency);
            IERC20(Currency.unwrap(currency)).safeTransfer(address(manager), owed);
            manager.settle();
        } else if (delta > 0) {
            manager.take(currency, address(this), uint256(delta));
        }
    }
}
