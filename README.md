<p align="center">
   <img src="chrome-extension/public/img/logo_transparent_bg_1000px.png" alt="Thadai Logo" height="300" />
</p>

# Thadai

A productivity protocol that uses blockchain as a commitment device. Pre configured websites are blocked by default - users must stake ETH on-chain to temporarily unblock them, creating a real financial cost for distraction.

Funds are fully refundable (after a cooldown), so this is not a revenue-extracting protocol. It's skin in the game.

## How It Works

```mermaid
flowchart TD
    subgraph Chrome Webpage Context
        CS[Content Script]
    end

    subgraph Chrome Extension Context
        BGW[Background Worker]
        PU[Popup]
    end

    subgraph Smart Contract Integration
        ETH["ethers.js Integration"]
    end

    subgraph Ethereum Network
        CONTRACT[ThadaiCore Contract]
    end

    CS -- "CS_IS_ACCESS_ALLOWED / CS_REQUEST_TOPUP" --> BGW
    BGW -- "BGW_ON_ACCESS_ALLOWED" --> CS
    BGW -- "Opens" --> PU
    PU -- "PU_ON_PURCHASE_ACCESS_SUCCESS / PU_ON_TOPUP_SUCCESS" --> BGW
    BGW -- "checkAccess (read-only)" --> ETH
    PU -- "purchaseAccess / withdrawFunds" --> ETH
    ETH -- "JSON-RPC / Signed Txn" --> CONTRACT
```

1. The **content script** detects visits to blocked sites and asks the background worker whether access is allowed.
2. The **background worker** checks the `ThadaiCore` contract. If access has expired, it opens the popup.
3. The user purchases access via the **popup** by sending ETH to the contract.
4. Once the transaction is confirmed on-chain, the site is unblocked for the purchased duration.
5. The user can withdraw their full balance at any time (subject to a cooldown).

## Components

### `chrome-extension/`

A Vite-based Chrome extension. Blocks a configurable list of sites and integrates with the ThadaiCore contract via ethers.js. All blockchain settings (RPC URL, contract address, private key) are configured in the extension's settings page and stored in Chrome local storage.

→ See [chrome-extension/README.md](chrome-extension/README.md)

### `contract-eth/`

The `ThadaiCore` Solidity contract - the decentralized access control engine. Key properties:

- **Immutable & ownerless**: no admin, no pause key, no upgrade path
- **Fully refundable**: users withdraw their entire deposited balance
- **Dynamic inflation**: rapid repeat purchases incur a price increase
- **Chainlink oracle**: ETH amounts auto-adjust for price volatility

Live on Sepolia: [`0xbD85aC44B2d0236f2a913CC003850899AE7a06af`](https://sepolia.etherscan.io/address/0xbd85ac44b2d0236f2a913cc003850899ae7a06af)

→ See [contract-eth/README.md](contract-eth/README.md)

### `events-watcher/`

Two lightweight Node.js scripts for off-chain monitoring:

- `thadai-hindsight.js` - fetch historical `AccessPurchased` / `UserWithdrawn` events over a block range
- `thadai-overlook.js` - watch for new events in real time

→ See [events-watcher/README](events-watcher/README)

## Quick Start

### Contract (Foundry)

```sh
cd contract-eth
forge build
forge test
```

### Chrome Extension

```sh
cd chrome-extension
npm install
npm run build
# Load the build/ directory as an unpacked extension in Chrome
```

### Events Watcher

```sh
cd events-watcher
npm install
node thadai-hindsight.js <RPC_URL> <CONTRACT_ADDRESS> [startBlock] [endBlock]
node thadai-overlook.js <RPC_URL> <CONTRACT_ADDRESS>
```

## Security

See [contract-eth/SECURITY.md](contract-eth/SECURITY.md) for the contract's full trust model and threat analysis.
