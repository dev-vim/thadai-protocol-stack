import { parseEther } from 'ethers'
import { MIN_ETH_DISPLAY } from './constants.js'
import { getThadaiContractAbi } from '../core/eth/thadai-contract.js'
import { ErrorDecoder } from 'ethers-decode-error'

/**
 * Format time duration in a human-readable format
 * @param {number} accessSeconds - Access time in seconds
 * @returns {string} Formatted time string (e.g., "24 min", "2 hr 15 min")
 */
export function formatAccessTime(accessSeconds) {
  const accessMinutes = accessSeconds / 60

  if (accessMinutes < 1) {
    return `${Math.round(accessSeconds)} sec`
  } else if (accessMinutes < 60) {
    return `${Math.round(accessMinutes)} min`
  } else {
    let hours = Math.floor(accessMinutes / 60)
    let minutes = Math.round(accessMinutes % 60)
    // Handle rounding up to next hour if minutes == 60
    if (minutes === 60) {
      hours += 1
      minutes = 0
    }
    if (minutes === 0) {
      return `${hours} hr`
    } else {
      return `${hours} hr ${minutes} min`
    }
  }
}

/**
 * Calculate access time from ETH amount
 * @param {number} ethAmount - Amount in ETH
 * @param {bigint} baseAccessPrice - Base access price in wei per second (from contract)
 * @returns {number} Access time in seconds
 */
export function calculateAccessTime(ethAmount, baseAccessPrice) {
  const weiAmount = parseEther(ethAmount.toString())
  return Number(weiAmount / baseAccessPrice)
}

/**
 * Convert a wei amount to ETH as a floating-point number.
 * @param {bigint|number|string} weiAmount
 * @returns {number}
 */
export function convertWeiToEth(weiAmount) {
  const ethAmount = parseFloat(weiAmount.toString()) / 1e18
  return ethAmount
}

/**
 * Format ETH amount for display
 * @param {number} ethAmount - Amount in ETH
 * @returns {string} Formatted ETH string
 */
export function formatEthAmount(ethAmount) {
  if (ethAmount < MIN_ETH_DISPLAY) {
    return '~0.0001 ETH'
  }
  const ethRounded = parseFloat(ethAmount.toFixed(4))
  return `${ethRounded.toFixed(4)} ETH`
}

/**
 * Decode a contract or network error into a human-readable string.
 * Handles known ethers error codes and custom ThadaiCore revert reasons.
 * @param {Error} error
 * @returns {Promise<string>}
 */
export async function formatContractError(error) {
  if (error.message === 'Failed to fetch') {
    return 'Unable to connect to the blockchain network.'
  }

  if (
    error.code === 'INSUFFICIENT_FUNDS' ||
    (error.info &&
      error.info.error &&
      error.info.error.message &&
      error.info.error.message.includes('Insufficient funds')) ||
    (typeof error.message === 'string' && error.message.includes('insufficient funds'))
  ) {
    return 'You do not have enough ETH to complete this transaction.'
  }

  const contractAbi = getThadaiContractAbi()
  const errorDecoder = ErrorDecoder.create([contractAbi])
  const { reason, type } = await errorDecoder.decode(error)

  if (reason === 'PaymentBelowMinimumAmount') {
    return 'The payment amount is below the minimum required.'
  } else if (reason === 'NoBalanceToWithdraw') {
    return 'There is no balance available to withdraw.'
  } else if (reason === 'WithdrawalCooldownActive') {
    return 'Withdrawal cooldown period is still active.'
  } else if (reason === 'InvalidOraclePrice') {
    return 'The price oracle returned an invalid price. Please try again later.'
  }
  return error
}
