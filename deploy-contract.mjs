/**
 * Deploy SatEscrow contract to OPNet testnet.
 * Run: cd frontend && node deploy-contract.mjs
 */
import { Wallet, TransactionFactory } from '@btc-vision/transaction';
import { networks } from '@btc-vision/bitcoin';
import { JSONRpcProvider } from 'opnet';
import fs from 'fs';

const network = networks.testnet;
const WASM_PATH = '../contracts/build/SatEscrow.wasm';

async function main() {
  // Use wallet #1 as deployer
  const walletsData = JSON.parse(fs.readFileSync('./wallets.json', 'utf8'));
  const w = walletsData[0];
  const wallet = new Wallet(w.wif, w.mldsaBase58, network);

  console.log(`Deployer: ${wallet.p2tr}`);
  console.log(`OPNet addr: ${wallet.address.p2op(network)}`);

  // Read bytecode
  const bytecode = fs.readFileSync(WASM_PATH);
  console.log(`Bytecode: ${bytecode.length} bytes\n`);

  // Provider
  const provider = new JSONRpcProvider('https://testnet.opnet.org', network);

  // Try both p2tr and p2op for UTXOs
  const p2op = wallet.address.p2op(network);
  const p2tr = wallet.p2tr;
  console.log(`Trying p2tr UTXOs: ${p2tr}`);

  let utxoResult = await provider.utxoManager.getUTXOs({ address: p2tr });
  console.log(`p2tr UTXOs: ${utxoResult.length}`);

  if (utxoResult.length === 0) {
    console.log(`Trying p2op UTXOs: ${p2op}`);
    utxoResult = await provider.utxoManager.getUTXOs({ address: p2op });
    console.log(`p2op UTXOs: ${utxoResult.length}`);
  }

  if (utxoResult.length === 0) {
    console.error('No UTXOs available. Make sure wallet is funded.');
    process.exit(1);
  }

  console.log('UTXOs found:', utxoResult.map(u => ({ value: u.value, scriptPubKey: u.scriptPubKey?.hex?.slice(0,20) })));

  // Get challenge
  console.log('Getting challenge...');
  const challenge = await provider.getChallenge();
  console.log(`Challenge epoch: ${challenge?.epochNumber}`);

  // Transaction factory
  const factory = new TransactionFactory();

  // Deploy using p2tr as from address (Taproot signing)
  console.log('\nSigning deployment...');
  const deployment = await factory.signDeployment({
    from: p2tr,
    utxos: utxoResult,
    signer: wallet.keypair,
    mldsaSigner: wallet.mldsaKeypair,
    network,
    feeRate: 5,
    priorityFee: 0n,
    gasSatFee: 10_000n,
    bytecode,
    challenge,
    linkMLDSAPublicKeyToAddress: true,
    revealMLDSAPublicKey: true,
  });

  console.log(`\nContract address: ${deployment.contractAddress}`);
  console.log(`Funding TX: ${deployment.transaction[0]?.slice(0, 40)}...`);
  console.log(`Reveal TX: ${deployment.transaction[1]?.slice(0, 40)}...`);

  // Broadcast
  console.log('\nBroadcasting funding TX...');
  const fundingResult = await provider.sendRawTransaction(deployment.transaction[0]);
  console.log(`Funding TX ID: ${fundingResult}`);

  console.log('Broadcasting reveal TX...');
  const revealResult = await provider.sendRawTransaction(deployment.transaction[1]);
  console.log(`Reveal TX ID: ${revealResult}`);

  console.log(`\n=============================`);
  console.log(`CONTRACT DEPLOYED: ${deployment.contractAddress}`);
  console.log(`=============================`);
  console.log(`\nUpdate .env: VITE_CONTRACT_ADDRESS=${deployment.contractAddress}`);

  // Save to file
  fs.writeFileSync('./deployed-address.txt', deployment.contractAddress);
}

main().catch(e => {
  console.error('Fatal:', e);
  process.exit(1);
});
