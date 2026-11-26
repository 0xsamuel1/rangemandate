// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {ModifyLiquidityParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";

/// @notice Immutable placement mandate for a dedicated pool and vault.
/// @dev Deploy with CREATE2 so the bottom 14 address bits equal 0x0800.
contract RangeMandateHook {
    error Unauthorized();
    error InvalidMandate();
    error AlreadyBound();
    error OutsideMandate();
    error RangeTooNarrow();
    error InvalidRange();

    IPoolManager public immutable manager;
    address public immutable binder;
    int24 public immutable minimumTick;
    int24 public immutable maximumTick;
    int24 public immutable minimumWidth;
    address public vault;

    constructor(IPoolManager manager_, int24 lower_, int24 upper_, int24 width_) {
        if (address(manager_) == address(0) || lower_ < -887272 || upper_ > 887272 || lower_ >= upper_ || width_ <= 0 || int256(width_) > int256(upper_) - lower_) revert InvalidMandate();
        manager = manager_;
        binder = msg.sender;
        minimumTick = lower_;
        maximumTick = upper_;
        minimumWidth = width_;
    }

    /// @notice One-time binding must finish before the pool receives liquidity.
    function bindVault(address vault_) external {
        if (msg.sender != binder || vault_ == address(0) || vault_.code.length == 0) revert Unauthorized();
        if (vault != address(0)) revert AlreadyBound();
        vault = vault_;
    }

    function validateRange(int24 lower, int24 upper, int24 spacing) public view {
        if (spacing <= 0 || lower >= upper || lower % spacing != 0 || upper % spacing != 0) revert InvalidRange();
        if (lower < minimumTick || upper > maximumTick) revert OutsideMandate();
        if (int256(upper) - lower < minimumWidth) revert RangeTooNarrow();
    }

    function beforeAddLiquidity(address sender, PoolKey calldata key, ModifyLiquidityParams calldata params, bytes calldata) external view returns (bytes4) {
        if (msg.sender != address(manager) || vault == address(0) || sender != vault) revert Unauthorized();
        validateRange(params.tickLower, params.tickUpper, key.tickSpacing);
        return this.beforeAddLiquidity.selector;
    }
}
