// Helper to set Thadai config in chrome.storage.local
export async function setThadaiConfig(page, overrides = {}) {
  const defaultConfig = {
    THADAI_USER_PRIVATE_KEY: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
    THADAI_CHAIN_NAME: 'anvil',
    THADAI_CHAIN_ID: '31337',
    THADAI_CHAIN_RPC_URL: 'http://localhost:7777',
    THADAI_CONTRACT_ADDRESS: '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512',
  }
  const config = { ...defaultConfig, ...overrides }
  await page.evaluate((cfg) => {
    chrome.storage.local.set(cfg)
  }, config)
}

const ANVIL_RPC_URL = 'http://localhost:7777'

async function anvilRpc(method, params = []) {
  const res = await fetch(ANVIL_RPC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
  })
  return res.json()
}

/** Save an Anvil state snapshot. Returns the snapshot ID. */
export async function anvilSnapshot() {
  const { result } = await anvilRpc('evm_snapshot')
  return result
}

/** Revert Anvil to a previous snapshot. */
export async function anvilRevert(snapshotId) {
  await anvilRpc('evm_revert', [snapshotId])
}

/** Advance Anvil's block timestamp by the given number of seconds, then mine a block. */
export async function anvilIncreaseTime(seconds) {
  await anvilRpc('evm_increaseTime', [seconds])
  await anvilRpc('evm_mine')
}
