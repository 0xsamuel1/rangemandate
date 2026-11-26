// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
contract DemoToken is ERC20 {
    constructor(string memory symbol_) ERC20(symbol_,symbol_) { _mint(msg.sender, 1_000_000 ether); }
}
