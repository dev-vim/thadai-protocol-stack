// --- Argument parsing ---
if (process.argv.length < 4) {
  console.error("Usage: node thadai-overlook.js <RPC_URL> <THADAI_CONTRACT_ADDRESS>");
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


                _____ _            _      _    ___              _          _   
              |_   _| |_  __ _ __| |__ _(_)  / _ \\__ _____ _ _| |___  ___| |__
                | | | ' \\/ _\` / _\` / _\` | | | (_) \\ V / -_) '_| / _ \\/ _ \\ / /
                |_| |_||_\\__,_\\__,_\\__,_|_|  \\___/ \\_/\\___|_| |_\\___/\\___/_\\_\\
                          
`;
console.log(banner);

const chainRpcUrl = process.argv[2];
const tokenAddress = process.argv[3];

try {

  const provider = new ethers.JsonRpcProvider(chainRpcUrl);
  const contract = new ethers.Contract(tokenAddress, abi, provider);

  console.log(`RPC URL: ${chainRpcUrl}`);
  console.log(`Contract Address: ${tokenAddress}`);

  console.log("This script is now listening for Thadai contract events...");
  console.log("-----------------------------------------------------");

  contract.on("AccessPurchased", (user, amount, value, event) => {
    console.log(`AccessPurchased event detected: user=${user}, amount=${amount}, accessUntil=${value}`);
  });

  contract.on("ConfigurationUpdated", (newBasePrice, newRedemptionCooldown, event) => {
    console.log(`ConfigurationUpdated event detected: newBasePrice=${newBasePrice}, newRedemptionCooldown=${newRedemptionCooldown}`);
  });

  contract.on("UserWithdrawn", (user, amount) => {
    console.log(`UserWithdrawn event detected: user=${user}, amount=${amount}`);
  });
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
