/**
 * Generate 10 wallets with seed phrases (mnemonics).
 * Run: cd frontend && node gen-seed-wallets.mjs
 */
import * as bip39 from 'bip39';
import { Mnemonic } from '@btc-vision/transaction';
import { networks } from '@btc-vision/bitcoin';
import fs from 'fs';

// Polyfill for Node 25 bip39 normalize bug
if (!String.prototype._origNormalize) {
  const origNormalize = String.prototype.normalize;
  if (!origNormalize) {
    String.prototype.normalize = function(form) { return this.toString(); };
  }
}

const network = networks.testnet;

console.log('Generating 10 wallets with seed phrases...\n');

const wallets = [];

for (let i = 0; i < 10; i++) {
  // Generate mnemonic directly
  const seed = bip39.generateMnemonic(128);
  console.log(`#${i + 1} seed: ${seed}`);

  const m = new Mnemonic(seed, '', network);
  const wallet = m.derive(0);

  const entry = {
    index: i + 1,
    seed,
    p2tr: wallet.p2tr,
    p2op: wallet.address.p2op(network),
    wif: wallet.toWIF(),
    mldsaBase58: wallet.toQuantumBase58(),
  };

  wallets.push(entry);
  console.log(`    p2tr: ${entry.p2tr}`);
  console.log(`    p2op: ${entry.p2op}\n`);

  try { m.zeroize?.(); } catch {}
  try { wallet.zeroize?.(); } catch {}
}

fs.writeFileSync('./seed-wallets.json', JSON.stringify(wallets, null, 2));
console.log('Saved to seed-wallets.json');
