/**
 * Generate 10 OPNet testnet wallets.
 * Run: node gen-wallets.mjs
 */
import { Wallet } from '@btc-vision/transaction';
import { networks } from '@btc-vision/bitcoin';
import fs from 'fs';

const NUM = 10;
const OUT = './wallets.json';

console.log(`Generating ${NUM} OPNet testnet wallets...\n`);

const wallets = [];

for (let i = 0; i < NUM; i++) {
  const w = Wallet.generate(networks.testnet);
  const a = w.address;

  const entry = {
    index: i + 1,
    p2tr: a.p2tr(networks.testnet),
    p2op: a.p2op(networks.testnet),
    wif: w.toWIF(),
    mldsaBase58: w.toQuantumBase58(),
    publicKeyHex: w.toPublicKeyHex(),
  };

  wallets.push(entry);
  console.log(`#${entry.index}  ${entry.p2op}`);
  console.log(`    p2tr: ${entry.p2tr}`);
}

fs.writeFileSync(OUT, JSON.stringify(wallets, null, 2));
console.log(`\nSaved to ${OUT}`);
