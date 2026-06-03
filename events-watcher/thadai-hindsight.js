// --- Argument parsing ---
if (process.argv.length < 4) {
    console.error("Usage: node thadai-hindsight.js <RPC_URL> <THADAI_CONTRACT_ADDRESS> [startBlock] [endBlock]");
    process.exit(1);
}
// --- End argument parsing ---

import { abi } from "./abi/thadai-core-abi.js";
import { ethers } from "ethers";

const banner = `
                                  vmlllllllllllllllllllllllllllllllllr
                                  rb00000000000000000000000000000000ak                              
                                  rb0000aaaaaaaaaaa0000aaaaaaaaaaaaaal                              
                                  rb000f          oa000k                                            
                                  rb000f          oa000k                                            
                                  rb000f          oa000k                                            
                                  rb000f          oa000k                                            
                                  rb000f          oa000k                                            
                                  rb000f          oa000k                                            
                                xmc0000000000000000000000000000agpy                                 
                            zxka000000000000000000000000000000000000gtz                             
                            sb00000bfikkllllllllllga000ellllkifa000000gw                            
                           ua000aiwz              oa000k       zxob0000bv                           
                           h0000gz                na000k          xd0000cy                          
                           d0000n                zla000n           wa000bp                          
                           g0000i                wf0000u            h000al                          
                           r0000bq              yk0000hy            j000ak                          
                            m00000hvzz       zysb0000eu            zf000an                          
                            zqc000000chkmmljgc000000hw             r0000bu                          
                              ypd0000000000000000aiuz             sc0000kz                          
                                 zwmd00000000bhrz               zna0000i                            
                                                            zyti00000anz                            
                              zyvvuuuuuuuuuuuuuuuuuuuuutspmid0000000huz                             
                           zkca0000000000000000000000000000000000dpx                                
                          uc000000000000000000000000000000aabfoy                                    
                          ma000gruvwwvvvvvvvvvvvvvvvvvwxz                                           
                          na00aw                                                                    
                          xc000l
                          
         _____ _               _       _          _           _     _       _     _   
        /__   \\ |__   __ _  __| | __ _(_)   /\\  /(_)_ __   __| |___(_) __ _| |__ | |_ 
          / /\\/ '_ \\ / _\` |/ _\` |/ _\` | |  / /_/ / | '_ \\ / _\` / __| |/ _\` | '_ \\| __|
         / /  | | | | (_| | (_| | (_| | | / __  /| | | | | (_| \\__ \\ | (_| | | | | |_ 
         \\/   |_| |_|\\__,_|\\__,_|\\__,_|_| \\/ /_/ |_|_| |_|\\__,_|___/_|\\__, |_| |_|\\__|
                                                              |___/           

`;
console.log(banner);

const chainRpcUrl = process.argv[2];
const tokenAddress = process.argv[3];

let provider, contract, fromBlock, toBlock;

if (process.argv.length >= 5) {
    fromBlock = parseInt(process.argv[4], 10);
}
if (process.argv.length >= 6) {
    toBlock = parseInt(process.argv[5], 10);
}

let accessPurchasedEvents = [], userWithdrawnEvents = [];
try {
    provider = new ethers.JsonRpcProvider(chainRpcUrl);
    contract = new ethers.Contract(tokenAddress, abi, provider);

    console.log(`RPC URL: ${chainRpcUrl}`);
    console.log(`Contract Address: ${tokenAddress}`);
    console.log("-----------------------------------------------------");

    if (fromBlock === undefined) {
        fromBlock = 0;
    }
    if (toBlock === undefined) {
        toBlock = await provider.getBlockNumber();
    }

    console.log(`Fetching events from block ${fromBlock} to block ${toBlock}...`);
    console.log("-----------------------------------------------------");

    accessPurchasedEvents = await contract.queryFilter("AccessPurchased", fromBlock, toBlock);
    userWithdrawnEvents = await contract.queryFilter("UserWithdrawn", fromBlock, toBlock);
} catch (error) {
    if (error && (error.code === 'ECONNREFUSED' || (error.errors && error.errors.some(e => e.code === 'ECONNREFUSED')))) {
        console.error("\n[ERROR] Could not connect to the Ethereum RPC node.\n\nJsonRpcProvider failed to detect network and cannot start up; retry in 1s (perhaps the URL is wrong or the node is not started)\n");
    } else {
        console.error("Error creating provider or contract:", error);
        console.error("------------------------------------------------------");
        console.error("Please check the RPC URL and contract address.");
    }
    process.exit(1);
}

// Tag events for sorting
const taggedAccessEvents = accessPurchasedEvents.map(event => ({
    type: "AccessPurchased",
    event
}));
const taggedWithdrawnEvents = userWithdrawnEvents.map(event => ({
    type: "UserWithdrawn",
    event
}));

const allEvents = [...taggedAccessEvents, ...taggedWithdrawnEvents];

if (allEvents.length === 0) {
    console.log("No events found in the specified block range.");
    console.log("-----------------------------------------------------");
    console.log("Finished fetching past events.");
    process.exit(0);
}

allEvents.sort((a, b) => a.event.blockNumber - b.event.blockNumber);

for (const tagged of allEvents) {
    const event = tagged.event;
    if (tagged.type === "AccessPurchased") {
        const { user, amount, accessUntil } = event.args;
        if (!user || !amount || !accessUntil) continue;
        console.log(`Block ${event.blockNumber} | AccessPurchased event: user=${user}, amount=${amount.toString()}, accessUntil=${accessUntil.toString()}`);
    } else if (tagged.type === "UserWithdrawn") {
        const { user, amount } = event.args;
        if (!user || !amount) continue;
        console.log(`Block ${event.blockNumber} | UserWithdrawn event: user=${user}, amount=${amount.toString()}`);
    }
}

console.log("-----------------------------------------------------");
console.log("Finished fetching past events.");