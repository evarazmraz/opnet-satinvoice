/**
 * Create escrow deals on SatEscrow contract.
 * Run: cd frontend && node create-deals.mjs
 */
import { Wallet } from '@btc-vision/transaction';
import { ABIDataTypes } from '@btc-vision/transaction';
import { networks } from '@btc-vision/bitcoin';
import { getContract, JSONRpcProvider, BitcoinAbiTypes } from 'opnet';
import fs from 'fs';

const network = networks.testnet;

function resolveContractAddress() {
  const fromEnv = process.env.CONTRACT_ADDRESS?.trim();
  if (fromEnv) return fromEnv;
  try {
    const fromFile = fs.readFileSync('./deployed-address.txt', 'utf8').trim();
    if (fromFile) return fromFile;
  } catch {
    // ignore missing file
  }
  return 'opt1sqp53p7jfhnnxj0wupu6zplyede79u086354tkqje';
}

const CONTRACT = resolveContractAddress();

const ABI = [
  { name: 'createDeal', inputs: [{ name: 'seller', type: ABIDataTypes.ADDRESS }, { name: 'arbiter', type: ABIDataTypes.ADDRESS }, { name: 'amount', type: ABIDataTypes.UINT256 }], outputs: [{ name: 'dealId', type: ABIDataTypes.UINT256 }], type: BitcoinAbiTypes.Function },
  { name: 'releaseFunds', inputs: [{ name: 'dealId', type: ABIDataTypes.UINT256 }], outputs: [], type: BitcoinAbiTypes.Function },
  { name: 'disputeDeal', inputs: [{ name: 'dealId', type: ABIDataTypes.UINT256 }], outputs: [], type: BitcoinAbiTypes.Function },
  { name: 'resolveDispute', inputs: [{ name: 'dealId', type: ABIDataTypes.UINT256 }, { name: 'favorBuyer', type: ABIDataTypes.BOOL }], outputs: [], type: BitcoinAbiTypes.Function },
  { name: 'getTotalDeals', constant: true, inputs: [], outputs: [{ name: 'total', type: ABIDataTypes.UINT256 }], type: BitcoinAbiTypes.Function },
  { name: 'getNextDealId', constant: true, inputs: [], outputs: [{ name: 'nextId', type: ABIDataTypes.UINT256 }], type: BitcoinAbiTypes.Function },
];

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function main() {
  const walletsData = JSON.parse(fs.readFileSync('./wallets.json', 'utf8'));

  // Restore wallets
  const wallets = [];
  for (const w of walletsData) {
    try {
      const wallet = new Wallet(w.wif, w.mldsaBase58, network);
      wallets.push({ idx: w.index, wallet, p2op: w.p2op, p2tr: w.p2tr });
    } catch (e) {
      console.log(`#${w.index} restore failed: ${e.message}`);
    }
  }
  console.log(`Restored ${wallets.length} wallets\n`);

  // Provider
  const provider = new JSONRpcProvider('https://testnet.opnet.org', network);

  // Helper: get contract for wallet
  function contractFor(w) {
    return getContract(CONTRACT, ABI, provider, network, w.wallet.address);
  }

  // Helper: send tx
  async function sendTx(callResult, w) {
    if (callResult.revert) throw new Error(`Revert: ${callResult.revert}`);
    return await callResult.sendTransaction({
      signer: w.wallet.keypair,
      mldsaSigner: w.wallet.mldsaKeypair,
      refundTo: w.p2tr,
      sender: w.p2tr,
      network,
      maximumAllowedSatToSpend: 5000000n,
      feeRate: 2,
    });
  }

  // Check initial state
  try {
    const readContract = getContract(CONTRACT, ABI, provider, network);
    const total = await readContract.getTotalDeals();
    console.log(`Current total deals: ${total.properties?.total || 0}\n`);
  } catch (e) {
    console.log(`Read state failed: ${e.message}\n`);
  }

  // ===== CREATE DEALS =====
  const deals = [];

  const plans = [
    { buyer: 0, seller: 1, arbiter: 2, amount: 50000n,  label: 'Small deal → release' },
    { buyer: 1, seller: 0, arbiter: 2, amount: 150000n, label: 'Medium deal → dispute+resolve' },
    { buyer: 2, seller: 3, arbiter: 0, amount: 100000n, label: 'Deal → leave active' },
    { buyer: 3, seller: 4, arbiter: 1, amount: 200000n, label: 'Big deal → dispute' },
    { buyer: 4, seller: 0, arbiter: 2, amount: 75000n,  label: 'Deal → leave active' },
  ];

  for (let i = 0; i < plans.length; i++) {
    const p = plans[i];
    const buyer = wallets[p.buyer % wallets.length];
    const seller = wallets[p.seller % wallets.length];
    const arbiter = wallets[p.arbiter % wallets.length];

    console.log(`\n--- Deal ${i + 1}: ${p.label} ---`);
    console.log(`  Buyer: #${buyer.idx}, Seller: #${seller.idx}, Arbiter: #${arbiter.idx}, Amount: ${p.amount} sats`);

    try {
      const contract = contractFor(buyer);
      const result = await contract.createDeal(seller.wallet.address, arbiter.wallet.address, p.amount);

      console.log(`  Simulated OK. Sending tx...`);
      const tx = await sendTx(result, buyer);
      console.log(`  TX sent!`);

      const dealId = result.properties?.dealId;
      console.log(`  Deal ID: ${dealId}`);
      deals.push({ dealId: Number(dealId || 0n), plan: p, buyer, seller, arbiter });
    } catch (e) {
      console.log(`  FAILED: ${e.message}`);
    }

    console.log(`  Waiting 10s...`);
    await sleep(10000);
  }

  // ===== ACTIONS =====
  console.log('\n\n===== EXECUTING ACTIONS =====\n');

  for (const deal of deals) {
    if (!deal.dealId) continue;
    const p = deal.plan;

    // Deal 1: release
    if (p.label.includes('release')) {
      console.log(`\nReleasing deal #${deal.dealId}...`);
      try {
        const contract = contractFor(deal.buyer);
        const result = await contract.releaseFunds(BigInt(deal.dealId));
        await sendTx(result, deal.buyer);
        console.log(`  Released!`);
      } catch (e) { console.log(`  FAILED: ${e.message}`); }
      await sleep(10000);
    }

    // Deal 2: dispute + resolve
    if (p.label.includes('dispute+resolve')) {
      console.log(`\nDisputing deal #${deal.dealId}...`);
      try {
        const contract = contractFor(deal.buyer);
        const result = await contract.disputeDeal(BigInt(deal.dealId));
        await sendTx(result, deal.buyer);
        console.log(`  Disputed!`);
      } catch (e) { console.log(`  FAILED: ${e.message}`); }
      await sleep(10000);

      console.log(`Resolving deal #${deal.dealId} (arbiter #${deal.arbiter.idx})...`);
      try {
        const contract = contractFor(deal.arbiter);
        const result = await contract.resolveDispute(BigInt(deal.dealId), true);
        await sendTx(result, deal.arbiter);
        console.log(`  Resolved!`);
      } catch (e) { console.log(`  FAILED: ${e.message}`); }
      await sleep(10000);
    }

    // Deal 4: dispute only
    if (p.label === 'Big deal → dispute') {
      console.log(`\nDisputing deal #${deal.dealId}...`);
      try {
        const contract = contractFor(deal.buyer);
        const result = await contract.disputeDeal(BigInt(deal.dealId));
        await sendTx(result, deal.buyer);
        console.log(`  Disputed!`);
      } catch (e) { console.log(`  FAILED: ${e.message}`); }
      await sleep(10000);
    }
  }

  // ===== FINAL STATE =====
  console.log('\n\n===== FINAL STATE =====\n');
  try {
    const readContract = getContract(CONTRACT, ABI, provider, network);
    const total = await readContract.getTotalDeals();
    const nextId = await readContract.getNextDealId();
    console.log(`Total deals: ${total.properties?.total}`);
    console.log(`Next deal ID: ${nextId.properties?.nextId}`);
  } catch (e) {
    console.log(`Read state failed: ${e.message}`);
  }

  console.log('\nDone!');
}

main().catch(e => { console.error('Fatal:', e); process.exit(1); });
