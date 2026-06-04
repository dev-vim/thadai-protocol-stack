<p align="center">
   <img src="chrome-extension/public/img/logo_transparent_bg_1000px.png" alt="Thadai Logo" height="300" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-green" alt="MIT License" />
  <img src="https://img.shields.io/badge/Solidity-%5E0.8.19-363636?logo=solidity" alt="Solidity" />
  <img src="https://img.shields.io/badge/built%20with-Foundry-FFBD00?logo=data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PC9zdmc+" alt="Foundry" />
  <img src="https://img.shields.io/badge/OpenZeppelin-5.6.1-4E5EE4?logo=openzeppelin" alt="OpenZeppelin" />
  <img src="https://img.shields.io/badge/Chainlink-oracle-375BD2?logo=chainlink" alt="Chainlink" />
  <img src="https://img.shields.io/badge/network-Sepolia-7B3FE4" alt="Sepolia" />
</p>

A behavioral commitment protocol backed by on-chain financial stakes. Users deposit ETH into an immutable smart contract to temporarily unlock access to distraction-prone sites - making the cost of distraction tangible and explicit.

The protocol is fully trust-minimized: no admin keys, no upgrade path, no fee extraction. Stakes are entirely refundable after a cooldown. Any environment capable of reading contract state and submitting transactions can serve as a client. Skin in the game, enforced in code.

## How It Works

The protocol has three logical layers:

1. **On-chain contract** (`ThadaiCore`) - the authoritative source of truth. Tracks per-user access windows, stake balances, and purchase history. Enforces cooldowns and dynamic pricing on-chain.
2. **Client interface** - any environment that can query contract state and sign transactions. The reference implementation is a Chrome extension, but the protocol places no constraints on the client layer.
3. **Off-chain monitoring** - event watchers for real-time and historical analytics, operating entirely read-only.

The core access flow:

1. The client checks `ThadaiCore` for an active access window (read-only call).
2. If expired, the user deposits ETH via `purchaseAccess` - confirmed on-chain before access is granted.
3. Access is valid for the purchased duration, after which a new deposit is required.
4. The user can call `withdrawFunds` at any time (subject to a cooldown) to recover their full balance.

### Reference Client Architecture (Chrome Extension)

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

## Components

### `contract-eth/`

The `ThadaiCore` Solidity contract - the decentralized access control engine and the core of the protocol. Key properties:

- **Immutable & ownerless**: no admin, no pause key, no upgrade path
- **Fully refundable**: users withdraw their entire deposited balance
- **Dynamic inflation**: rapid repeat purchases incur a price increase
- **Chainlink oracle**: ETH amounts auto-adjust for price volatility

Live on Sepolia: [`0xbD85aC44B2d0236f2a913CC003850899AE7a06af`](https://sepolia.etherscan.io/address/0xbd85ac44b2d0236f2a913cc003850899ae7a06af)

→ See [contract-eth/README.md](contract-eth/README.md)

### `chrome-extension/`

The reference client implementation. A Vite-based Chrome extension that intercepts navigation to a configurable list of sites and enforces the on-chain access state via ethers.js. Demonstrates how any environment with JSON-RPC access and signing capability can integrate with the protocol.

→ See [chrome-extension/README.md](chrome-extension/README.md)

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
