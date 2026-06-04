// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.19;

import {Script} from "forge-std/Script.sol";
import {ThadaiCore} from "../src/ThadaiCore.sol";
import {DeployThadaiCore} from "./DeployThadaiCore.s.sol";

contract DeployThadaiCoreTest is Script {
    function run(address priceFeed) external returns (ThadaiCore) {
        uint256 baseAccessPriceUsd = 20e10; // test value in 8-decimal USD scale
        uint256 minimumPaymentUsd = 24000e10; // test value in 8-decimal USD scale
        uint16 withdrawCooldownPeriodInDays = 1;
        uint16 inflationWindowInHours = 1;
        uint16 inflationPercentPerWindow = 10;
        DeployThadaiCore deployer = new DeployThadaiCore();
        return deployer.deployThadaiCore(
            baseAccessPriceUsd,
            minimumPaymentUsd,
            priceFeed,
            withdrawCooldownPeriodInDays,
            inflationWindowInHours,
            inflationPercentPerWindow
        );
    }
}
