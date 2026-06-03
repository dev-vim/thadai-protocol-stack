// @ts-check
import { test, expect } from './fixtures/extension'
import { setThadaiConfig } from './util/helper'

test('popup without config', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
  await expect(page.locator('#popup-banner-message')).toHaveText(
    'Kindly set up your configuration in the settings to proceed',
  )
})

test('popup after set config', async ({ page, context, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
  const [settingsPage] = await Promise.all([
    context.waitForEvent('page'),
    page.click('#settings-btn'),
  ])
  await settingsPage.waitForSelector('#save-settings-btn')

  // Fill in blockchain settings
  await settingsPage.fill(
    '#private-key-input',
    '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  )
  await settingsPage.fill('#chain-name-input', 'anvil')
  await settingsPage.fill('#chain-id-input', '31337')
  await settingsPage.fill('#chain-rpc-url-input', 'http://localhost:7777')
  await settingsPage.fill(
    '#thadai-contract-address-input',
    '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512',
  )
  await settingsPage.click('#save-settings-btn')
  await settingsPage.click('#save-settings-btn')
  // Click the back button to return to popup
  await settingsPage.click('#settings-back-btn')
  // Manually reload the popup page
  await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
  // Set the configuration in the popup page's context
  await setThadaiConfig(page)
  // Reload the popup page to pick up the configuration
  await page.reload()
  await page.waitForSelector('#popup-user-inputs-section')
})

test('popup when is rpc unavailable', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
  await expect(page.locator('#popup-banner-message')).toHaveText(
    'Kindly set up your configuration in the settings to proceed',
  )
  // Set the configuration in the popup page's context
  await setThadaiConfig(page)
  await page.evaluate(() => {
    chrome.storage.local.set({ THADAI_CHAIN_RPC_URL: 'http://localhost:1234' })
  })
  // Reload the popup page to pick up the config
  await page.reload()
  await expect(page.locator('#popup-banner-message')).toHaveText(
    'Unable to connect to the blockchain network - check connection or configuration',
  )
})

test('popup when is rpc becomes available eventually', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
  await expect(page.locator('#popup-banner-message')).toHaveText(
    'Kindly set up your configuration in the settings to proceed',
  )
  // Set the configuration in the popup page's context
  await setThadaiConfig(page)
  await page.evaluate(() => {
    chrome.storage.local.set({ THADAI_CHAIN_RPC_URL: 'http://localhost:1234' })
  })
  await page.reload()
  await expect(page.locator('#popup-banner-message')).toHaveText(
    'Unable to connect to the blockchain network - check connection or configuration',
  )
  await page.evaluate(() => {
    chrome.storage.local.set({ THADAI_CHAIN_RPC_URL: 'http://localhost:7777' })
  })
  await page.reload()
  await page.waitForSelector('#popup-user-inputs-section')
})

test('popup with correct chain ID proceeds normally', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
  // Chain ID 31337 matches the local Anvil node
  await setThadaiConfig(page, { THADAI_CHAIN_ID: '31337' })
  await page.reload()
  await page.waitForSelector('#popup-user-inputs-section')
})

test('popup with wrong chain ID shows mismatch banner', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
  // Chain ID 1 (mainnet) does not match the local Anvil node (31337)
  await setThadaiConfig(page, { THADAI_CHAIN_ID: '1' })
  await page.reload()
  await expect(page.locator('#popup-banner-message')).toHaveText(
    'Chain ID mismatch - the connected network does not match your configured chain ID',
  )
})

test('popup with valid contract address proceeds normally', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
  await setThadaiConfig(page)
  await page.reload()
  await page.waitForSelector('#popup-user-inputs-section')
})

test('popup with invalid contract address shows banner', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
  await setThadaiConfig(page, { THADAI_CONTRACT_ADDRESS: 'not-a-real-address' })
  await page.reload()
  await expect(page.locator('#popup-banner-message')).toHaveText(
    'Invalid contract address - please check the address in your settings',
  )
})

test('popup slider updates usage hint on input change', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
  await setThadaiConfig(page)
  await page.reload()
  await page.waitForSelector('#popup-user-inputs-section')

  const slider = page.locator('#popup-amount-slider')
  const usageHint = page.locator('#popup-usage-hint')

  // Capture initial hint text
  const initialHint = await usageHint.textContent()

  // Move slider to its max value
  const max = await slider.getAttribute('max')
  await slider.evaluate((el, val) => {
    el.value = val
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, max)

  // Usage hint should update and differ from initial
  await expect(usageHint).not.toHaveText(initialHint)
  // Should contain ETH and a time unit
  await expect(usageHint).toContainText('ETH')
})

test('popup shows PaymentBelowMinimumAmount error on undersized topup', async ({
  page,
  extensionId,
}) => {
  test.setTimeout(30_000)
  await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
  await setThadaiConfig(page)
  await page.reload()
  await page.waitForSelector('#popup-user-inputs-section')

  // Override slider constraints and set a value below the contract minimum (0.00024 ETH)
  const slider = page.locator('#popup-amount-slider')
  await slider.evaluate((el) => {
    el.min = '0.00001'
    el.step = '0.00001'
    el.value = '0.0001'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })

  // Listen for the alert dialog before clicking
  const dialogPromise = page.waitForEvent('dialog')
  await page.click('#popup-user-deposit-intent-button')
  const dialog = await dialogPromise
  expect(dialog.message()).toContain('The payment amount is below the minimum required')
  await dialog.accept()
})
