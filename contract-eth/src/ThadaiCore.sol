// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import {ReentrancyGuard} from "openzeppelin-contracts/contracts/utils/ReentrancyGuard.sol";
import {IThadaiCore} from "./IThadaiCore.sol";
import {AggregatorV3Interface} from "@chainlink/contracts/src/v0.8/shared/interfaces/AggregatorV3Interface.sol";

/**
 * @title ThadaiCore
 * @notice Access control contract with a payment based approach and withdrawal cooldowns
 * @dev Users purchase access time with ETH and can withdraw their funds after a cooldown period.
 *      This contract is intentionally ownerless and immutable. Configuration is set at deploy time.
 * @author developer.thevimal98@gmail.com
 */
contract ThadaiCore is IThadaiCore, ReentrancyGuard {
    // Errors
    error InvalidBasePrice();
    error InvalidMinimumPayment();
    error InvalidPriceFeedAddress();
    error InvalidOraclePrice();

    // Struct to store user access information
    struct UserAccess {
        uint256 balance; // Total balance deposited by user
        uint256 accessUntilTime; // Timestamp until which user has access
        uint256 lastPurchaseTime; // Last time user purchased access
        uint256 lastRedemptionTime; // Last time user redeemed/withdrew funds
        uint64 totalAccessSecondsPurchased; // Total access time purchased by user
        uint256 totalPaid; // Total amount paid by user
    }

    // Contract configuration
    /// @notice Price for 1 second of access in USD (8-decimal scale, matching Chainlink)
    uint256 public immutable BASE_ACCESS_PRICE_USD;

    /// @notice Minimum payment required in USD (8-decimal scale, matching Chainlink)
    uint256 public immutable MINIMUM_PAYMENT_USD;

    /// @notice Chainlink ETH/USD price feed
    AggregatorV3Interface public immutable PRICE_FEED;

    /// @notice Time period users must wait between withdrawals
    uint256 public immutable WITHDRAW_COOLDOWN_PERIOD;

    /// @notice User inflation parameters for dynamic pricing
    uint256 public immutable INFLATION_WINDOW_PERIOD;
    uint16 public immutable INFLATION_PERCENT;

    /// @notice Mapping from user address to their access information
    mapping(address => UserAccess) public userAccess;

    /**
     * @notice Initialize the contract with configuration parameters
     * @dev Constructor sets initial values for access pricing, minimum payment, withdrawal cooldown, and inflation parameters
     * @param _baseAccessPriceUsd Price for 1 second of access in USD (8-decimal scale)
     * @param _minimumPaymentUsd Minimum payment required in USD (8-decimal scale)
     * @param _priceFeed Address of the Chainlink ETH/USD price feed
     * @param _withdrawCooldownInDays Days users must wait between withdrawals
     * @param _inflationWindowInHours Hours within which inflation applies
     * @param _inflationPercent Percent increase in price during inflation window
     */
    constructor(
        uint256 _baseAccessPriceUsd,
        uint256 _minimumPaymentUsd,
        address _priceFeed,
        uint16 _withdrawCooldownInDays,
        uint16 _inflationWindowInHours,
        uint16 _inflationPercent
    ) {
        if (_baseAccessPriceUsd == 0) revert InvalidBasePrice();
        if (_minimumPaymentUsd == 0) revert InvalidMinimumPayment();
        if (_priceFeed == address(0)) revert InvalidPriceFeedAddress();
        BASE_ACCESS_PRICE_USD = _baseAccessPriceUsd;
        MINIMUM_PAYMENT_USD = _minimumPaymentUsd;
        PRICE_FEED = AggregatorV3Interface(_priceFeed);
        WITHDRAW_COOLDOWN_PERIOD = _withdrawCooldownInDays * 1 days;
        INFLATION_WINDOW_PERIOD = _inflationWindowInHours * 1 hours;
        INFLATION_PERCENT = _inflationPercent;
    }

    /**
     * @notice Purchase access time by sending ETH to the contract
     * @dev Main function to purchase access time. Users can deposit anytime and access time
     *      is calculated based on the payment amount. Existing access is extended if still active.
     */
    function purchaseAccess() external payable {
        uint256 currentMinimumPayment = _getMinimumPaymentWei();
        if (msg.value < currentMinimumPayment) {
            revert PaymentBelowMinimumAmount(currentMinimumPayment);
        }
        UserAccess storage access = userAccess[msg.sender];
        uint256 unlockedAccessSeconds =
            calculateAccessFromPayment(msg.value, _getApplicableInflationPercent(access.lastPurchaseTime));
        uint256 currentTime = block.timestamp;
        uint256 newAccessUntil;
        if (access.accessUntilTime > currentTime) {
            newAccessUntil = access.accessUntilTime + unlockedAccessSeconds;
        } else {
            newAccessUntil = currentTime + unlockedAccessSeconds;
        }
        access.balance += msg.value;
        access.accessUntilTime = newAccessUntil;
        access.totalPaid += msg.value;
        access.lastPurchaseTime = currentTime;
        // Unlikely that a user would purchase more than ~584,000 years of access, so uint64 is sufficient for total seconds purchased
        // casting to 'uint64' is safe because unlockedAccessSeconds is bounded by practical ETH supply and time limits
        // forge-lint: disable-next-line(unsafe-typecast)
        access.totalAccessSecondsPurchased += uint64(unlockedAccessSeconds);
        emit AccessPurchased(msg.sender, msg.value, newAccessUntil);
    }

    /**
     * @notice Check if a user currently has active access
     * @dev Checks if user's access period has not expired and returns remaining time
     * @param _user Address of the user to check
     * @return hasAccess Boolean indicating if user has active access
     * @return remainingSeconds Seconds remaining in access period (0 if no access)
     */
    function checkAccess(address _user) public view returns (bool hasAccess, uint256 remainingSeconds) {
        UserAccess storage access = userAccess[_user];
        uint256 currentTime = block.timestamp;
        if (access.accessUntilTime > currentTime) {
            hasAccess = true;
            remainingSeconds = access.accessUntilTime - currentTime;
        } else {
            hasAccess = false;
            remainingSeconds = 0;
        }
    }

    /**
     * @notice Withdraw user deposited funds if not in cooldown period
     * @dev Allows user (msg.sender) to withdraw their entire balance if eligible. Enforces redemption cooldown
     *      to prevent frequent withdrawals. Resets user data after successful withdrawal.
     */
    function withdrawFunds() external nonReentrant {
        UserAccess storage access = userAccess[msg.sender];
        if (access.balance == 0) {
            revert NoBalanceToWithdraw();
        }

        // User can only withdraw after redemption cooldown
        if (!_canUserWithdraw(access)) {
            revert WithdrawalCooldownActive(uint64(block.timestamp - access.lastRedemptionTime));
        }

        uint256 withdrawAmount = access.balance;

        // Reset user data and update redemption time
        access.balance = 0;
        access.accessUntilTime = 0;
        access.lastRedemptionTime = block.timestamp;

        // Transfer funds
        (bool transferSuccess,) = payable(msg.sender).call{value: withdrawAmount}("");
        if (!transferSuccess) {
            revert WithdrawalTransferFailed(msg.sender, withdrawAmount);
        }

        emit UserWithdrawn(msg.sender, withdrawAmount);
    }

    /**
     * @notice Get comprehensive access information for a user
     * @dev Returns all user access data including balance, access status, and withdrawal eligibility
     * @param _user Address of the user to query
     * @return balance User's current balance in contract
     * @return accessUntilTime Timestamp when access expires
     * @return lastPurchaseTime Last time user purchased access
     * @return lastRedemptionTime Last time user withdrew funds (0 if never withdrawn)
     * @return totalAccessSecondsPurchased Total access time user has purchased historically
     * @return totalPaid Total amount user has paid historically
     * @return canWithdraw True if user can withdraw now (cooldown passed)
     * @return cooldownRemaining Time remaining until next withdrawal (0 if can withdraw)
     * @return applicableInflationPercent Inflation percent applicable to user based on last purchase time
     */
    function getUserAccessInfo(address _user)
        public
        view
        returns (
            uint256 balance,
            uint256 accessUntilTime,
            uint256 lastPurchaseTime,
            uint256 lastRedemptionTime,
            uint64 totalAccessSecondsPurchased,
            uint256 totalPaid,
            bool canWithdraw,
            uint64 cooldownRemaining,
            uint256 applicableInflationPercent
        )
    {
        UserAccess storage access = userAccess[_user];
        canWithdraw = _canUserWithdraw(access);
        cooldownRemaining = _getWithdrawalCooldownRemaining(access);
        applicableInflationPercent = _getApplicableInflationPercent(access.lastPurchaseTime);
        return (
            access.balance,
            access.accessUntilTime,
            access.lastPurchaseTime,
            access.lastRedemptionTime,
            access.totalAccessSecondsPurchased,
            access.totalPaid,
            canWithdraw,
            cooldownRemaining,
            applicableInflationPercent
        );
    }

    /**
     * @notice Get current pricing and cooldown configuration
     * @dev Returns the base access price, minimum payment, withdrawal cooldown, inflation window, and inflation percent
     * @return _baseAccessPriceWei Current price for 1 second of access in wei (derived from oracle)
     * @return _minimumPaymentWei Current minimum payment in wei (derived from oracle)
     * @return _baseAccessPriceUsd Price for 1 second of access in USD (8-decimal scale)
     * @return _minimumPaymentUsd Minimum payment in USD (8-decimal scale)
     * @return _withdrawCooldownInDays Days users must wait between withdrawals
     * @return _inflationWindowInHours Hours within which inflation applies
     * @return _inflationPercent Percent increase in price during inflation window
     */
    function getAccessPricingInfo()
        public
        view
        returns (
            uint256 _baseAccessPriceWei,
            uint256 _minimumPaymentWei,
            uint256 _baseAccessPriceUsd,
            uint256 _minimumPaymentUsd,
            uint256 _withdrawCooldownInDays,
            uint256 _inflationWindowInHours,
            uint256 _inflationPercent
        )
    {
        return (
            _getBaseAccessPriceWei(),
            _getMinimumPaymentWei(),
            BASE_ACCESS_PRICE_USD,
            MINIMUM_PAYMENT_USD,
            WITHDRAW_COOLDOWN_PERIOD / 1 days,
            INFLATION_WINDOW_PERIOD / 1 hours,
            INFLATION_PERCENT
        );
    }

    /**
     * @notice Check if user can withdraw based on redemption cooldown
     * @dev Internal function to check withdrawal eligibility. First-time users can withdraw immediately,
     *      returning users must wait for cooldown period to pass.
     * @param userAccessData Storage reference to the user's access data
     * @return canWithdraw True if user can withdraw now
     */
    function _canUserWithdraw(UserAccess storage userAccessData) internal view returns (bool canWithdraw) {
        // If user has no balance, they cannot withdraw
        if (userAccessData.balance == 0) {
            return false;
        }
        // If user has never withdrawn before, they can withdraw immediately
        if (userAccessData.lastRedemptionTime == 0) {
            return true;
        }
        // Check if enough time has passed since last withdrawal
        uint256 timeSinceLastWithdrawal = block.timestamp - userAccessData.lastRedemptionTime;
        return timeSinceLastWithdrawal >= WITHDRAW_COOLDOWN_PERIOD;
    }

    /**
     * @notice Get time remaining until user can withdraw again
     * @dev Internal function to calculate remaining cooldown time. Returns 0 if user can withdraw now
     *      or has never withdrawn before.
     * @param _userAccessData Storage reference to the user's access data
     * @return cooldownRemaining Time remaining in seconds (0 if can withdraw now)
     */
    function _getWithdrawalCooldownRemaining(UserAccess storage _userAccessData)
        internal
        view
        returns (uint64 cooldownRemaining)
    {
        if (_userAccessData.lastRedemptionTime == 0) {
            return 0;
        }

        uint256 timeSinceLastWithdrawal = block.timestamp - _userAccessData.lastRedemptionTime;

        if (timeSinceLastWithdrawal >= WITHDRAW_COOLDOWN_PERIOD) {
            return 0;
        } else {
            // casting to 'uint64' is safe because the result is < WITHDRAW_COOLDOWN_PERIOD, which is a small number of days in seconds
            // forge-lint: disable-next-line(unsafe-typecast)
            return uint64(WITHDRAW_COOLDOWN_PERIOD - timeSinceLastWithdrawal);
        }
    }

    /**
     * @notice Internal function to determine applicable inflation percent based on last purchase time
     * @param lastPurchaseTime Last time user purchased access
     * @return percent Inflation percent to apply
     */
    function _getApplicableInflationPercent(uint256 lastPurchaseTime) internal view returns (uint256 percent) {
        if (lastPurchaseTime != 0 && block.timestamp - lastPurchaseTime < INFLATION_WINDOW_PERIOD) {
            return INFLATION_PERCENT;
        }
        return 0;
    }

    /**
     * @notice Calculate how many seconds of access a payment amount would provide
     * @dev Public view function to calculate access time from payment amount using live oracle price
     * @param _payment Amount in wei to calculate access for
     * @param _applicableInflationPercent Inflation percent to apply to base price
     * @return accessSeconds Number of seconds of access the payment would provide
     */
    function calculateAccessFromPayment(uint256 _payment, uint256 _applicableInflationPercent)
        public
        view
        returns (uint256 accessSeconds)
    {
        uint256 currentBasePrice = _getBaseAccessPriceWei();
        uint256 adjustedPrice = currentBasePrice + ((currentBasePrice * _applicableInflationPercent) / 100);
        accessSeconds = _payment / adjustedPrice;
    }

    /**
     * @notice Get the latest ETH/USD price from the Chainlink feed
     * @dev Validates that the price is positive
     * @return price ETH price in USD with 8 decimals
     */
    function _getLatestEthPriceUsd() internal view returns (uint256 price) {
        (, int256 answer,,,) = PRICE_FEED.latestRoundData();
        if (answer <= 0) revert InvalidOraclePrice();
        // casting to 'uint256' is safe because we checked answer > 0
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint256(answer);
    }

    /**
     * @notice Derive the current base access price in wei from the USD price and oracle
     * @return weiPrice Price per second of access in wei
     */
    function _getBaseAccessPriceWei() internal view returns (uint256 weiPrice) {
        weiPrice = (BASE_ACCESS_PRICE_USD * 1e18) / _getLatestEthPriceUsd();
    }

    /**
     * @notice Derive the current minimum payment in wei from the USD price and oracle
     * @return weiMin Minimum payment in wei
     */
    function _getMinimumPaymentWei() internal view returns (uint256 weiMin) {
        weiMin = (MINIMUM_PAYMENT_USD * 1e18) / _getLatestEthPriceUsd();
    }

    /**
     * @notice Get the current ETH balance held by the contract
     * @dev Returns the total ETH balance stored in the contract from all user deposits
     * @return Current contract balance in wei
     */
    function getContractBalance() public view returns (uint256) {
        return address(this).balance;
    }
}
