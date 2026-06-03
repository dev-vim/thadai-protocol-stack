// @ts-check
import { test, expect } from './fixtures/extension'
import { setThadaiConfig, anvilSnapshot, anvilRevert, anvilIncreaseTime } from './util/helper'

// Serial: tests share a single Anvil instance and time-manipulation must not overlap
test.describe.serial('e2e behavior', () => {
  test('purchase access scenario', async ({ page, extensionId }) => {
    test.setTimeout(60_000)
    await page.goto('https://reddit.com')
    await page.waitForSelector('#thadai-viewport-blocker', { timeout: 10000 })
    // Check if the blocker element exists in the DOM
    const blocker = await page.$('#thadai-viewport-blocker')
    expect(blocker).not.toBeNull()
    // Optionally, check if it is visible
    const isVisible = await blocker.isVisible()
    expect(isVisible).toBe(true)
    // If you want to check inside the shadow DOM:
    const shadowRoot = await blocker.evaluateHandle((el) => el.shadowRoot)
    // For example, check for a button inside the shadow root
    const unblockButton = await shadowRoot.$('#thadai-viewport-blocker-unblock-button')
    expect(unblockButton).not.toBeNull()
    await unblockButton.click()
    // Navigate to the popup page
    await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
    await setThadaiConfig(page)
    // Reload the popup page to pick up the configuration
    await page.reload()
    await page.waitForSelector('#popup-user-inputs-section')
    const purchaseAccessButton = await page.$('#popup-user-deposit-intent-button')
    // The deposit intent button should show Purchase Access
    expect(purchaseAccessButton).not.toBeNull()
    expect(await purchaseAccessButton.textContent()).toBe('Purchase access')
    // Before clicking, the variable POPUP_OPENED_PROGRAMATICALLY should be set to true
    await page.evaluate(() => {
      chrome.storage.local.set({ POPUP_OPENED_PROGRAMATICALLY: true })
    })
    await page.click('#popup-user-deposit-intent-button')
    const [popupClosed] = await Promise.all([page.waitForEvent('close')])
    // At this point, you know the popup closed as expected.
    // Open a new page for further actions
    const newPage = await page.context().newPage()
    await newPage.goto('https://reddit.com')
    // The viewport blocker should be gone after purchase access flow
    await newPage.waitForSelector('#thadai-viewport-blocker', { state: 'detached', timeout: 10000 })
    const blockerAfter = await newPage.$('#thadai-viewport-blocker')
    expect(blockerAfter).toBeNull()
  })

  test('topup access scenario', async ({ page, extensionId }) => {
    test.setTimeout(60_000)
    await page.goto('https://reddit.com')
    await page.waitForSelector('#thadai-viewport-blocker', { timeout: 10000 })
    // Check if the blocker element exists in the DOM
    const blocker = await page.$('#thadai-viewport-blocker')
    expect(blocker).not.toBeNull()
    // Optionally, check if it is visible
    const isVisible = await blocker.isVisible()
    expect(isVisible).toBe(true)
    // If you want to check inside the shadow DOM:
    const shadowRoot = await blocker.evaluateHandle((el) => el.shadowRoot)
    // For example, check for a button inside the shadow root
    const unblockButton = await shadowRoot.$('#thadai-viewport-blocker-unblock-button')
    expect(unblockButton).not.toBeNull()
    await unblockButton.click()
    // Navigate to the popup page
    await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
    await setThadaiConfig(page)
    // Reload the popup page to pick up the configuration
    await page.reload()
    await page.waitForSelector('#popup-user-inputs-section')
    const purchaseAccessButton = await page.$('#popup-user-deposit-intent-button')
    // The deposit intent button should show Purchase Access
    expect(purchaseAccessButton).not.toBeNull()
    expect(await purchaseAccessButton.textContent()).toBe('Purchase access')
    // Before clicking, the variable POPUP_OPENED_PROGRAMATICALLY should be set to true
    await page.evaluate(() => {
      chrome.storage.local.set({ POPUP_OPENED_PROGRAMATICALLY: true })
    })
    await page.click('#popup-user-deposit-intent-button')
    const [popupClosed] = await Promise.all([page.waitForEvent('close')])
    // At this point, you know the popup closed as expected.
    // Open a new page for further actions
    const newPage = await page.context().newPage()
    await newPage.goto('https://reddit.com')
    // The viewport blocker should be gone after purchase access flow
    await newPage.waitForSelector('#thadai-viewport-blocker', { state: 'detached', timeout: 10000 })
    const blockerAfter = await newPage.$('#thadai-viewport-blocker')
    expect(blockerAfter).toBeNull()
    // Now, simulate the user having some access but needing to top up
    // Navigate to the popup page
    await newPage.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
    await setThadaiConfig(newPage)
    await newPage.reload()
    await newPage.waitForSelector('#popup-user-inputs-section')
    const topUpButton = await newPage.$('#popup-user-deposit-intent-button')
    // The deposit intent button should now show Top Up Access
    expect(topUpButton).not.toBeNull()
    expect(await topUpButton.textContent()).toBe('Topup access')
  })

  test('blocker reappears after access expires via evm_increaseTime', async ({
    page,
    extensionId,
  }) => {
    test.setTimeout(90_000)
    const snapshotId = await anvilSnapshot()
    try {
      // Purchase access through the popup
      await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
      await setThadaiConfig(page)
      await page.reload()
      await page.waitForSelector('#popup-user-inputs-section')
      await page.evaluate(() => {
        chrome.storage.local.set({ POPUP_OPENED_PROGRAMATICALLY: true })
      })
      await page.click('#popup-user-deposit-intent-button')
      await page.waitForEvent('close')

      // Verify access is active — blocker should NOT appear
      const accessPage = await page.context().newPage()
      await accessPage.goto('https://reddit.com')
      await accessPage.waitForSelector('#thadai-viewport-blocker', {
        state: 'detached',
        timeout: 10000,
      })
      const blockerWhileActive = await accessPage.$('#thadai-viewport-blocker')
      expect(blockerWhileActive).toBeNull()

      // Fast-forward Anvil past the access window (1 day)
      await anvilIncreaseTime(86400)

      // Navigate again — blocker should reappear since access has expired
      const expiredPage = await page.context().newPage()
      await expiredPage.goto('https://reddit.com')
      await expiredPage.waitForSelector('#thadai-viewport-blocker', { timeout: 10000 })
      const blockerAfterExpiry = await expiredPage.$('#thadai-viewport-blocker')
      expect(blockerAfterExpiry).not.toBeNull()
    } finally {
      // Restore Anvil state so time manipulation doesn't affect other tests
      await anvilRevert(snapshotId)
    }
  })

  test('withdraw balance scenario with cooldown bypass', async ({ page, extensionId }) => {
    test.setTimeout(120_000)
    const snapshotId = await anvilSnapshot()
    try {
      // --- Step 1: Purchase access ---
      await page.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
      await setThadaiConfig(page)
      await page.reload()
      await page.waitForSelector('#popup-user-inputs-section')
      await page.evaluate(() => {
        chrome.storage.local.set({ POPUP_OPENED_PROGRAMATICALLY: true })
      })
      await page.click('#popup-user-deposit-intent-button')
      await page.waitForEvent('close')

      // --- Step 2: First withdrawal (no cooldown for first-time) ---
      const popupPage = await page.context().newPage()
      await popupPage.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
      await setThadaiConfig(popupPage)
      await popupPage.reload()
      await popupPage.waitForSelector('#popup-user-inputs-section')
      // Withdraw button should be visible (first withdrawal, no cooldown)
      const withdrawBtn = popupPage.locator('#popup-user-withdraw-intent-button')
      await expect(withdrawBtn).toBeVisible()
      // Click withdraw and expect success alert
      const successDialogPromise = popupPage.waitForEvent('dialog')
      await withdrawBtn.click()
      const successDialog = await successDialogPromise
      expect(successDialog.message()).toContain('Withdrawal successful')
      await successDialog.accept()

      // --- Step 3: Purchase again ---
      const popup2 = await page.context().newPage()
      await popup2.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
      await setThadaiConfig(popup2)
      await popup2.reload()
      await popup2.waitForSelector('#popup-user-inputs-section')
      await popup2.evaluate(() => {
        chrome.storage.local.set({ POPUP_OPENED_PROGRAMATICALLY: true })
      })
      await popup2.click('#popup-user-deposit-intent-button')
      await popup2.waitForEvent('close')

      // --- Step 5: Try withdraw immediately — should be blocked by cooldown ---
      const popup3 = await page.context().newPage()
      await popup3.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
      await setThadaiConfig(popup3)
      await popup3.reload()
      await popup3.waitForSelector('#popup-user-inputs-section')
      // Withdraw button should be hidden (cooldown active)
      const hiddenWithdrawBtn = popup3.locator('#popup-user-withdraw-intent-button')
      await expect(hiddenWithdrawBtn).toBeHidden()

      // --- Step 6: Time-travel past 1-day cooldown ---
      await anvilIncreaseTime(86401)

      // --- Step 7: Reload popup — withdraw button should now be visible ---
      const popup4 = await page.context().newPage()
      await popup4.goto(`chrome-extension://${extensionId}/src/popup/popup.html`)
      await setThadaiConfig(popup4)
      await popup4.reload()
      await popup4.waitForSelector('#popup-user-inputs-section')
      const cooldownClearedBtn = popup4.locator('#popup-user-withdraw-intent-button')
      await expect(cooldownClearedBtn).toBeVisible()
      // Click withdraw and expect success
      const finalDialogPromise = popup4.waitForEvent('dialog')
      await cooldownClearedBtn.click()
      const finalDialog = await finalDialogPromise
      expect(finalDialog.message()).toContain('Withdrawal successful')
      await finalDialog.accept()
    } finally {
      await anvilRevert(snapshotId)
    }
  })
}) // end describe.serial
