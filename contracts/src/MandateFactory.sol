// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {RangeMandateHook} from "./RangeMandateHook.sol";
import {MandateVault} from "./MandateVault.sol";

contract MandateFactory {
    error InvalidHookAddress();
    event VaultCreated(address indexed vault, address indexed hook, address indexed depositor);
    struct Config {
        IPoolManager manager;
        address token0;
        address token1;
        address curator;
        int24 lower;
        int24 upper;
        int24 width;
        int24 spacing;
        uint24 fee;
        uint256 cooldown;
        uint160 sqrtPriceX96;
    }
    function create(bytes32 salt, Config calldata config) external returns (MandateVault vault, RangeMandateHook hook) {
        hook = new RangeMandateHook{salt:salt}(config.manager, config.lower, config.upper, config.width);
        if (uint160(address(hook)) & 0x3fff != 0x0800) revert InvalidHookAddress();
        PoolKey memory key = PoolKey(Currency.wrap(config.token0), Currency.wrap(config.token1), config.fee, config.spacing, IHooks(address(hook)));
        vault = new MandateVault(config.manager, hook, key, msg.sender, config.curator, config.cooldown);
        hook.bindVault(address(vault));
        config.manager.initialize(key, config.sqrtPriceX96);
        emit VaultCreated(address(vault), address(hook), msg.sender);
    }
}
