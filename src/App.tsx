import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWalletConnect } from '@btc-vision/walletconnect';
import { getContract } from 'opnet';
import { address as btcAddress, networks as btcNetworks } from '@btc-vision/bitcoin';
import { AddressTypes, AddressVerificator } from '@btc-vision/transaction';
import { motion } from 'motion/react';
import {
  BadgeCheck,
  CalendarClock,
  Check,
  Coins,
  Copy,
  ExternalLink,
  Filter,
  FileText,
  Landmark,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { SAT_INVOICE_ABI, type ISatInvoiceContract } from './abi/SatInvoiceABI';

type RuntimeStatus = 'idle' | 'loading' | 'live' | 'empty' | 'invalid' | 'error';
type InvoiceStatus = 'draft' | 'active' | 'paid' | 'disputed' | 'cancelled';
type NavSection = 'hero' | 'milestones' | 'offers' | 'analytics' | 'contract';

type InvoiceRow = {
  id: number;
  issuer: string;
  counterparty: string;
  amountSats: bigint;
  status: InvoiceStatus;
  milestones: number;
  paidMilestones: number;
  createdAt: string;
};

type Stats = {
  totalInvoices: number;
  openInvoices: number;
  paidMilestones: number;
  disputedMilestones: number;
  tvlSats: bigint;
};

const DEFAULT_CONTRACT_ADDRESS = (import.meta.env.VITE_CONTRACT_ADDRESS || '').trim();
const CONTRACT_OVERRIDE_KEY = 'sat_invoice_contract_address';
const REFRESH_INTERVAL = 30_000;

const DEMO_INVOICES: InvoiceRow[] = [
  { id: 1, issuer: 'opt1issuer...a4f', counterparty: 'opt1counter...19a', amountSats: 12_500_000n, status: 'active', milestones: 3, paidMilestones: 1, createdAt: 'Block #742905' },
  { id: 2, issuer: 'opt1issuer...b7d', counterparty: 'opt1counter...a11', amountSats: 8_100_000n, status: 'paid', milestones: 2, paidMilestones: 2, createdAt: 'Block #742873' },
  { id: 3, issuer: 'opt1issuer...c0e', counterparty: 'opt1counter...f55', amountSats: 5_400_000n, status: 'disputed', milestones: 4, paidMilestones: 2, createdAt: 'Block #742861' },
];

const DEMO_CASHFLOW = [32, 35, 48, 42, 50, 58, 62, 70, 68, 76, 79, 84];

function toSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
}

function getSdkNetwork(network: { network?: string } | null | undefined) {
  switch (network?.network) {
    case 'testnet': return btcNetworks.testnet;
    case 'mainnet': return btcNetworks.bitcoin;
    case 'regtest': return btcNetworks.regtest;
    default: return null;
  }
}

function isValidContractAddress(address: string, network: { network?: string } | null | undefined): boolean {
  const sdkNetwork = getSdkNetwork(network);
  if (!sdkNetwork || !address) return false;
  const detected = AddressVerificator.detectAddressType(address, sdkNetwork);
  return detected === AddressTypes.P2OP || detected === AddressTypes.P2PK;
}

function truncate(value: string): string {
  if (value.length <= 14) return value;
  return `${value.slice(0, 8)}...${value.slice(-4)}`;
}

function formatSats(value: bigint): string {
  const n = Number(value);
  if (n >= 1e8) return `${(n / 1e8).toFixed(4)} BTC`;
  return `${n.toLocaleString()} sats`;
}

function extractBlockHeight(value: string): number {
  const matched = value.match(/\d+/);
  if (!matched) return 0;
  const parsed = Number(matched[0]);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeAddress(value: string): string {
  return value.trim().toLowerCase();
}

function getLookupCandidates(value: string, sdkNetwork: ReturnType<typeof getSdkNetwork>): string[] {
  const trimmed = value.trim();
  const candidates = new Set<string>([trimmed]);
  if (!sdkNetwork) return Array.from(candidates);

  try {
    const script = btcAddress.toOutputScript(trimmed, sdkNetwork);
    const canonical = btcAddress.fromOutputScript(script, sdkNetwork);
    if (canonical) candidates.add(canonical);
  } catch {
    // no-op
  }

  return Array.from(candidates);
}

function statusFromCode(code: number): InvoiceStatus {
  switch (code) {
    case 0: return 'draft';
    case 1: return 'active';
    case 2: return 'paid';
    case 3: return 'disputed';
    default: return 'cancelled';
  }
}

function statusClass(status: InvoiceStatus): string {
  if (status === 'paid') return 'ok';
  if (status === 'disputed') return 'danger';
  if (status === 'active') return 'pending';
  return 'neutral';
}

async function resolveCounterparty(
  provider: { getPublicKeyInfo: (value: string, isContract: boolean) => Promise<unknown> },
  raw: string,
  sdkNetwork: ReturnType<typeof getSdkNetwork>,
): Promise<unknown> {
  const candidates = getLookupCandidates(raw, sdkNetwork);

  for (const candidate of candidates) {
    try {
      const resolved = await provider.getPublicKeyInfo(candidate, false);
      if (resolved && typeof resolved === 'object' && 'equals' in resolved) return resolved;
    } catch {
      // continue
    }
  }

  for (const candidate of candidates) {
    try {
      const resolved = await provider.getPublicKeyInfo(candidate, true);
      if (resolved && typeof resolved === 'object' && 'equals' in resolved) return resolved;
    } catch {
      // continue
    }
  }

  throw new Error('Cannot resolve counterparty address. Use a valid tb1/opt1/public key.');
}

function CashflowChart({ series }: { series: number[] }) {
  const max = Math.max(...series);
  const min = Math.min(...series);
  const span = Math.max(1, max - min);

  const points = series.map((value, idx) => ({
    x: (idx / (series.length - 1)) * 100,
    y: ((max - value) / span) * 68 + 12,
  }));
  const line = points.map((point, idx) => `${idx === 0 ? 'M' : 'L'}${point.x},${point.y}`).join(' ');
  const area = `${line} L100,90 L0,90 Z`;

  return (
    <div className="panel chart" id="analytics">
      <header>
        <p className="kicker">Cashflow</p>
        <h3>Projected Invoice Liquidity</h3>
      </header>
      <svg viewBox="0 0 100 90" aria-label="Cashflow chart">
        <defs>
          <linearGradient id="cashFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(78,120,255,0.4)" />
            <stop offset="100%" stopColor="rgba(78,120,255,0.04)" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#cashFill)" />
        <path d={line} fill="none" stroke="rgba(78,120,255,1)" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
      <div className="metrics">
        <span>High: {max}k sats</span>
        <span>Low: {min}k sats</span>
        <span>Window: 12d</span>
      </div>
    </div>
  );
}

function InvoiceBoard({
  rows,
  onRelease,
  actionLoading,
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  sortBy,
  onSortByChange,
}: {
  rows: InvoiceRow[];
  onRelease: (id: number) => void;
  actionLoading: string | null;
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: 'all' | InvoiceStatus;
  onStatusFilterChange: (value: 'all' | InvoiceStatus) => void;
  sortBy: 'newest' | 'amount_desc' | 'amount_asc';
  onSortByChange: (value: 'newest' | 'amount_desc' | 'amount_asc') => void;
}) {
  return (
    <div className="panel offers" id="offers">
      <header>
        <p className="kicker">Invoices</p>
        <h3>Live Invoice Ledger</h3>
      </header>
      <div className="invoice-tools">
        <label className="search-field">
          <Search size={14} />
          <input value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder="Search by address or ID" />
        </label>
        <label>
          <Filter size={14} />
          <select value={statusFilter} onChange={(event) => onStatusFilterChange(event.target.value as 'all' | InvoiceStatus)}>
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="paid">Paid</option>
            <option value="disputed">Disputed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
        <label>
          Sort
          <select value={sortBy} onChange={(event) => onSortByChange(event.target.value as 'newest' | 'amount_desc' | 'amount_asc')}>
            <option value="newest">Newest</option>
            <option value="amount_desc">Amount high-low</option>
            <option value="amount_asc">Amount low-high</option>
          </select>
        </label>
      </div>
      <div className="thead invoices-head">
        <span>ID</span>
        <span>Counterparty</span>
        <span>Amount</span>
        <span>Status</span>
        <span>Action</span>
      </div>
      {rows.length === 0 && (
        <div className="empty-row">
          <span>No invoices match current filters.</span>
        </div>
      )}
      {rows.map((row) => (
        <div className="trow invoices-row" key={row.id}>
          <span>#{row.id}</span>
          <span>{truncate(row.counterparty)}</span>
          <span>{formatSats(row.amountSats)}</span>
          <span className={`pill ${statusClass(row.status)}`}>{row.status}</span>
          <span>
            {row.status === 'active' ? (
              <button type="button" className="table-btn" onClick={() => onRelease(row.id)}>
                {actionLoading === `release-${row.id}` ? 'Sending...' : 'Release'}
              </button>
            ) : (
              <span className="muted">-</span>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const [invoiceAmount, setInvoiceAmount] = useState('0.25');
  const [counterparty, setCounterparty] = useState('');
  const [milestones, setMilestones] = useState('3');

  const {
    publicKey,
    provider,
    address,
    network,
    signer,
    walletAddress,
    walletBalance,
    walletType,
    openConnectModal,
    disconnect,
  } = useWalletConnect();

  const connected = publicKey !== null;
  const isOpWallet = walletType === 'OP_WALLET';
  const sdkNetwork = getSdkNetwork(network);
  const onOpnetTestnet = network?.network === 'testnet';

  const [contractAddress, setContractAddress] = useState(DEFAULT_CONTRACT_ADDRESS);
  const [contractInput, setContractInput] = useState(DEFAULT_CONTRACT_ADDRESS);
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatus>('idle');
  const [runtimeHint, setRuntimeHint] = useState('Set invoice contract address and connect wallet for live mode.');
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [invoiceSort, setInvoiceSort] = useState<'newest' | 'amount_desc' | 'amount_asc'>('newest');
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [activeSection, setActiveSection] = useState<NavSection>('hero');

  const [stats, setStats] = useState<Stats>({
    totalInvoices: DEMO_INVOICES.length,
    openInvoices: DEMO_INVOICES.filter((row) => row.status === 'active').length,
    paidMilestones: DEMO_INVOICES.reduce((sum, row) => sum + row.paidMilestones, 0),
    disputedMilestones: DEMO_INVOICES.filter((row) => row.status === 'disputed').length,
    tvlSats: DEMO_INVOICES.reduce((sum, row) => sum + row.amountSats, 0n),
  });
  const [invoices, setInvoices] = useState<InvoiceRow[]>(DEMO_INVOICES);

  const contractAddressValid = isValidContractAddress(contractAddress, network);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const scrollToSection = useCallback((id: NavSection) => {
    toSection(id);
    setActiveSection(id);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = window.localStorage.getItem(CONTRACT_OVERRIDE_KEY)?.trim();
    if (saved) {
      setContractAddress(saved);
      setContractInput(saved);
    }
  }, []);

  useEffect(() => {
    const sections: NavSection[] = ['hero', 'milestones', 'offers', 'analytics', 'contract'];

    const updateActive = () => {
      let current: NavSection = 'hero';
      for (const id of sections) {
        const element = document.getElementById(id);
        if (!element) continue;
        if (element.getBoundingClientRect().top - 140 <= 0) {
          current = id;
        }
      }
      setActiveSection(current);
    };

    updateActive();
    window.addEventListener('scroll', updateActive, { passive: true });
    return () => window.removeEventListener('scroll', updateActive);
  }, []);

  const fetchLive = useCallback(async () => {
    if (!provider || !sdkNetwork || !contractAddress || !contractAddressValid) return;

    setLoading(true);
    setRuntimeStatus('loading');
    setRuntimeHint('Reading invoice ledger from chain...');

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const contract = getContract<ISatInvoiceContract>(contractAddress, SAT_INVOICE_ABI, provider as any, sdkNetwork);
      const statsResult = await contract.getStats();
      if (statsResult.revert) {
        setRuntimeStatus('error');
        setRuntimeHint(`getStats reverted: ${statsResult.revert}`);
        return;
      }

      const countResult = await contract.getInvoicesCount();
      const count = countResult.revert ? 0 : Number(countResult.properties.count);

      const fetched: InvoiceRow[] = [];
      for (let i = 0; i < count; i++) {
        const invoiceResult = await contract.getInvoice(BigInt(i));
        if (invoiceResult.revert) continue;
        const invoice = invoiceResult.properties;

        const issuerRaw = String(invoice.issuer);
        const counterpartyRaw = String(invoice.counterparty);

        fetched.push({
          id: i,
          issuer: issuerRaw,
          counterparty: counterpartyRaw,
          amountSats: invoice.totalAmount,
          status: statusFromCode(Number(invoice.status)),
          milestones: Number(invoice.milestones),
          paidMilestones: Number(invoice.paidMilestones),
          createdAt: `Block #${invoice.createdAt.toString()}`,
        });
      }

      setStats({
        totalInvoices: Number(statsResult.properties.totalInvoices),
        openInvoices: Number(statsResult.properties.openInvoices),
        paidMilestones: Number(statsResult.properties.paidMilestones),
        disputedMilestones: Number(statsResult.properties.disputedMilestones),
        tvlSats: statsResult.properties.tvlSats,
      });
      setInvoices(fetched.length > 0 ? fetched : DEMO_INVOICES);

      if (count > 0) {
        setRuntimeStatus('live');
        setRuntimeHint(`Live mode. Loaded ${count} invoices from contract.`);
      } else {
        setRuntimeStatus('empty');
        setRuntimeHint('Contract connected but no invoices yet. Showing demo rows.');
      }
    } catch (error) {
      console.error('SatInvoice fetch failed', error);
      setRuntimeStatus('error');
      setRuntimeHint(error instanceof Error ? error.message : 'Failed to read invoice contract.');
    } finally {
      setLoading(false);
    }
  }, [provider, sdkNetwork, contractAddress, contractAddressValid]);

  useEffect(() => {
    if (!contractAddress) {
      setRuntimeStatus('idle');
      setRuntimeHint('Set invoice contract address to enable live mode.');
      return;
    }
    if (!contractAddressValid) {
      setRuntimeStatus('invalid');
      setRuntimeHint('Invalid contract address for current network.');
      return;
    }
    if (!provider || !sdkNetwork) {
      setRuntimeStatus('idle');
      setRuntimeHint('Connect wallet on OPNet Testnet to read live data.');
      return;
    }

    fetchLive();
    intervalRef.current = setInterval(fetchLive, REFRESH_INTERVAL);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [provider, sdkNetwork, contractAddress, contractAddressValid, fetchLive]);

  const applyContractAddress = useCallback(() => {
    const next = contractInput.trim();
    setContractAddress(next);
    if (typeof window !== 'undefined') {
      if (next) window.localStorage.setItem(CONTRACT_OVERRIDE_KEY, next);
      else window.localStorage.removeItem(CONTRACT_OVERRIDE_KEY);
    }
    setNotice({ type: 'success', text: next ? 'Contract address updated.' : 'Contract address cleared.' });
  }, [contractInput]);

  const copyContractAddress = useCallback(async () => {
    if (!contractAddress) {
      setNotice({ type: 'error', text: 'No contract address to copy.' });
      return;
    }

    try {
      await navigator.clipboard.writeText(contractAddress);
      setCopiedAddress(true);
      setNotice({ type: 'success', text: 'Contract address copied.' });
      setTimeout(() => setCopiedAddress(false), 1200);
    } catch {
      setNotice({ type: 'error', text: 'Clipboard copy failed.' });
    }
  }, [contractAddress]);

  const runTx = useCallback(async (
    actionKey: string,
    fn: (contract: ISatInvoiceContract) => Promise<unknown>,
  ) => {
    if (!provider || !address || !walletBalance || !sdkNetwork || !contractAddress || !contractAddressValid || (!isOpWallet && !signer) || !onOpnetTestnet) {
      setNotice({ type: 'error', text: 'Wallet not ready. Connect OP_WALLET on OPNet Testnet first.' });
      return;
    }

    setActionLoading(actionKey);
    try {
      const senderAddress = walletAddress || address.p2tr(sdkNetwork);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const contract = getContract<ISatInvoiceContract>(contractAddress, SAT_INVOICE_ABI, provider as any, sdkNetwork, address as any);
      const txResult = await fn(contract);
      if (!txResult || typeof txResult !== 'object') {
        setNotice({ type: 'error', text: 'Unexpected transaction response.' });
        return;
      }

      const callResult = txResult as {
        revert?: string;
        sendTransaction?: (args: unknown) => Promise<unknown>;
      };

      if (callResult.revert) {
        setNotice({ type: 'error', text: `Transaction reverted: ${callResult.revert}` });
        return;
      }
      if (typeof callResult.sendTransaction !== 'function') {
        setNotice({ type: 'error', text: 'Transaction object has no sendTransaction().' });
        return;
      }

      await callResult.sendTransaction({
        signer: (isOpWallet ? null : signer) as any, // eslint-disable-line @typescript-eslint/no-explicit-any
        mldsaSigner: null,
        refundTo: senderAddress,
        sender: senderAddress,
        network: sdkNetwork,
        maximumAllowedSatToSpend: BigInt(walletBalance.confirmed),
        feeRate: 2,
      });

      setNotice({ type: 'success', text: 'Transaction sent. Refreshing...' });
      setTimeout(fetchLive, 3000);
    } catch (error) {
      console.error('SatInvoice tx failed', error);
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Transaction failed.' });
    } finally {
      setActionLoading(null);
    }
  }, [provider, address, walletBalance, sdkNetwork, contractAddress, contractAddressValid, isOpWallet, signer, walletAddress, fetchLive, onOpnetTestnet]);

  const handleCreateInvoice = useCallback(async () => {
    if (!provider || !sdkNetwork || !address) {
      setNotice({ type: 'error', text: 'Connect wallet first.' });
      return;
    }

    const amountNum = Number(invoiceAmount);
    const milestonesNum = Number(milestones);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setNotice({ type: 'error', text: 'Invoice amount must be positive.' });
      return;
    }
    if (!Number.isInteger(milestonesNum) || milestonesNum <= 0 || milestonesNum > 10) {
      setNotice({ type: 'error', text: 'Milestones must be integer from 1 to 10.' });
      return;
    }
    if (!counterparty.trim()) {
      setNotice({ type: 'error', text: 'Counterparty is required.' });
      return;
    }

    let counterpartyAddress: unknown;
    try {
      const ownAliases = new Set<string>();
      for (const candidate of [
        ...getLookupCandidates(address.p2tr(sdkNetwork), sdkNetwork),
        ...getLookupCandidates(address.p2op(sdkNetwork), sdkNetwork),
      ]) {
        ownAliases.add(normalizeAddress(candidate));
      }
      counterpartyAddress = ownAliases.has(normalizeAddress(counterparty))
        ? address
        : await resolveCounterparty(provider as any, counterparty, sdkNetwork); // eslint-disable-line @typescript-eslint/no-explicit-any
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : 'Invalid counterparty address.' });
      return;
    }

    const amountSats = BigInt(Math.round(amountNum * 1e8));
    await runTx('create', async (contract) => contract.createInvoice(counterpartyAddress, amountSats, milestonesNum));
  }, [provider, sdkNetwork, address, invoiceAmount, milestones, counterparty, runTx]);

  const handleRelease = useCallback(async (id: number) => {
    await runTx(`release-${id}`, async (contract) => contract.releaseInvoice(BigInt(id)));
  }, [runTx]);

  const visibleInvoices = useMemo(() => {
    const query = invoiceSearch.trim().toLowerCase();
    const filtered = invoices.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (!query) return true;
      return (
        row.id.toString().includes(query) ||
        row.counterparty.toLowerCase().includes(query) ||
        row.issuer.toLowerCase().includes(query)
      );
    });

    const sorted = [...filtered];
    if (invoiceSort === 'amount_desc') {
      sorted.sort((a, b) => Number(b.amountSats - a.amountSats));
    } else if (invoiceSort === 'amount_asc') {
      sorted.sort((a, b) => Number(a.amountSats - b.amountSats));
    } else {
      sorted.sort((a, b) => extractBlockHeight(b.createdAt) - extractBlockHeight(a.createdAt));
    }

    return sorted;
  }, [invoices, invoiceSearch, statusFilter, invoiceSort]);

  const cashflowSeries = useMemo(() => {
    const ratio = Number(stats.tvlSats / 1_000_000n) || DEMO_CASHFLOW[DEMO_CASHFLOW.length - 1];
    return DEMO_CASHFLOW.map((value, idx) => Math.max(20, value + Math.round((ratio / 20) - idx / 2)));
  }, [stats.tvlSats]);

  const runtimeTag = {
    idle: { label: 'Idle', className: 'pill neutral' },
    loading: { label: 'Syncing', className: 'pill pending' },
    live: { label: 'Live', className: 'pill ok' },
    empty: { label: 'No Rows', className: 'pill pending' },
    invalid: { label: 'Invalid Contract', className: 'pill danger' },
    error: { label: 'RPC Error', className: 'pill danger' },
  }[runtimeStatus];

  const factoringOffers = useMemo(() => [
    { fund: 'NorthBridge Liquidity', apr: '6.8%', advance: '82%', score: Math.max(60, 96 - stats.disputedMilestones) },
    { fund: 'Atlas Invoice Pool', apr: '7.4%', advance: '79%', score: Math.max(58, 90 - stats.disputedMilestones) },
    { fund: 'Signal Capital Desk', apr: '9.1%', advance: '85%', score: Math.max(55, 82 - stats.disputedMilestones) },
    { fund: 'Delta Fast Finance', apr: '11.3%', advance: '90%', score: Math.max(50, 74 - stats.disputedMilestones) },
  ], [stats.disputedMilestones]);

  const statusMix = useMemo(() => {
    const total = Math.max(1, invoices.length);
    const active = invoices.filter((row) => row.status === 'active').length;
    const paid = invoices.filter((row) => row.status === 'paid').length;
    const disputed = invoices.filter((row) => row.status === 'disputed').length;
    const other = invoices.length - active - paid - disputed;
    return [
      { label: 'Active', value: active, pct: Math.round((active / total) * 100), tone: 'active' },
      { label: 'Paid', value: paid, pct: Math.round((paid / total) * 100), tone: 'paid' },
      { label: 'Disputed', value: disputed, pct: Math.round((disputed / total) * 100), tone: 'disputed' },
      { label: 'Other', value: other, pct: Math.round((other / total) * 100), tone: 'other' },
    ];
  }, [invoices]);

  return (
    <div className="page">
      <header className="top">
        <button className="brand" type="button" onClick={() => scrollToSection('hero')}>
          <div className="logo"><FileText size={16} /></div>
          <div>
            <p className="kicker">OPNet Billing Layer</p>
            <strong>SatInvoice</strong>
          </div>
        </button>

        <nav role="tablist" aria-label="SatInvoice sections">
          <button type="button" className={activeSection === 'hero' ? 'active' : ''} onClick={() => scrollToSection('hero')}>Dashboard</button>
          <button type="button" className={activeSection === 'milestones' ? 'active' : ''} onClick={() => scrollToSection('milestones')}>Milestones</button>
          <button type="button" className={activeSection === 'offers' ? 'active' : ''} onClick={() => scrollToSection('offers')}>Invoices</button>
          <button type="button" className={activeSection === 'analytics' ? 'active' : ''} onClick={() => scrollToSection('analytics')}>Analytics</button>
          <button type="button" className={activeSection === 'contract' ? 'active' : ''} onClick={() => scrollToSection('contract')}>Contract</button>
        </nav>

        <div className="top-right">
          <span className={runtimeTag.className}>{runtimeTag.label}</span>
          {connected ? (
            <button className="wallet" type="button" onClick={disconnect}>
              <Wallet size={14} />
              {walletAddress ? `${walletAddress.slice(0, 8)}...${walletAddress.slice(-4)}` : 'Connected'}
            </button>
          ) : (
            <button className="wallet cta" type="button" onClick={openConnectModal}>
              <ShieldCheck size={14} /> Connect OP_WALLET
            </button>
          )}
        </div>
      </header>

      <main>
        <section className="hero" id="hero">
          <motion.article
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
          >
            <p className="kicker">Invoice orchestration on Bitcoin L1</p>
            <h1>On-chain invoices with escrow milestones and instant factoring.</h1>
            <p className="muted">
              Issue invoices, split payments by milestones, and unlock early liquidity from verified funds.
            </p>
            <div className="hero-cta">
              <button className="primary" type="button" onClick={handleCreateInvoice}>
                {actionLoading === 'create' ? <><RefreshCw size={16} className="spin" /> Creating...</> : <><Plus size={16} /> New Invoice</>}
              </button>
              <button className="secondary" type="button"><Landmark size={16} /> Open Marketplace</button>
              <button className="ghost-btn" type="button" onClick={fetchLive} disabled={loading}>
                <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
              </button>
            </div>
            <p className="muted small runtime-note">{runtimeHint}</p>
            <p className="muted tiny">Visible rows: {visibleInvoices.length} / {invoices.length}</p>
            {notice && <p className={`notice ${notice.type}`}>{notice.text}</p>}
          </motion.article>

          <aside className="cards">
            <div className="panel mini">
              <p className="kicker">Total Escrowed</p>
              <h3>{formatSats(stats.tvlSats)}</h3>
            </div>
            <div className="panel mini">
              <p className="kicker">Open Invoices</p>
              <h3>{stats.openInvoices}</h3>
            </div>
            <div className="panel mini">
              <p className="kicker">Paid Milestones</p>
              <h3>{stats.paidMilestones}</h3>
            </div>
            <div className="panel mini">
              <p className="kicker">Wallet Balance</p>
              <h3>{walletBalance ? `${(Number(walletBalance.confirmed) / 1e8).toFixed(4)} tBTC` : 'Not linked'}</h3>
            </div>
          </aside>
        </section>

        <section className="builder panel" id="milestones">
          <header>
            <p className="kicker">Quick Builder</p>
            <h3>Create Invoice Draft</h3>
          </header>
          <div className="builder-grid">
            <label>
              Counterparty
              <input value={counterparty} onChange={(event) => setCounterparty(event.target.value)} placeholder="tb1p... / opt1..." />
            </label>
            <label>
              Amount (BTC)
              <input value={invoiceAmount} onChange={(event) => setInvoiceAmount(event.target.value)} placeholder="0.25" />
            </label>
            <label>
              Milestones
              <input value={milestones} onChange={(event) => setMilestones(event.target.value)} placeholder="3" />
            </label>
            <button type="button" className="primary full" onClick={handleCreateInvoice}>
              <BadgeCheck size={16} /> Save On-chain Draft
            </button>
          </div>
        </section>

        <section className="contract panel" id="contract">
          <header>
            <p className="kicker">Contract Source</p>
            <h3>SatInvoice Contract Address</h3>
          </header>
          <div className="contract-grid">
            <input value={contractInput} onChange={(event) => setContractInput(event.target.value)} placeholder="opt1s..." />
            <button type="button" className="ghost-btn" onClick={applyContractAddress}>Apply</button>
            <button type="button" className="ghost-btn" onClick={copyContractAddress}>
              {copiedAddress ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
            </button>
          </div>
          <p className="muted small break">Current: {contractAddress || 'not set'}</p>
          {contractAddress && (
            <a href={`https://testnet.opscan.org/account/${contractAddress}`} target="_blank" rel="noopener" className="explorer-link">
              View on Explorer <ExternalLink size={14} />
            </a>
          )}
        </section>

        <section className="grid">
          <div className="panel timeline">
            <header>
              <p className="kicker">Factoring</p>
              <h3>Funding Offers</h3>
            </header>
            <div className="thead">
              <span>Fund</span>
              <span>APR</span>
              <span>Advance</span>
              <span>Score</span>
            </div>
            {factoringOffers.map((offer) => (
              <div className="trow" key={offer.fund}>
                <span>{offer.fund}</span>
                <span>{offer.apr}</span>
                <span>{offer.advance}</span>
                <span>{offer.score}</span>
              </div>
            ))}
          </div>

          <InvoiceBoard
            rows={visibleInvoices}
            onRelease={handleRelease}
            actionLoading={actionLoading}
            search={invoiceSearch}
            onSearchChange={setInvoiceSearch}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            sortBy={invoiceSort}
            onSortByChange={setInvoiceSort}
          />
        </section>

        <section className="grid">
          <CashflowChart series={cashflowSeries} />
          <div className="panel risk">
            <header>
              <p className="kicker">Health</p>
              <h3>Collection Status</h3>
            </header>
            <div className="meter-row">
              <span><TrendingUp size={14} /> Settlement Reliability</span>
              <strong>{Math.max(55, 97 - stats.disputedMilestones)}%</strong>
            </div>
            <div className="meter"><div style={{ width: `${Math.max(55, 97 - stats.disputedMilestones)}%` }} /></div>
            <div className="meter-row">
              <span><CalendarClock size={14} /> On-time Ratio</span>
              <strong>{Math.max(50, 92 - stats.disputedMilestones * 2)}%</strong>
            </div>
            <div className="meter"><div style={{ width: `${Math.max(50, 92 - stats.disputedMilestones * 2)}%` }} /></div>
            <div className="meter-row">
              <span><Coins size={14} /> Liquidity Coverage</span>
              <strong>{Math.max(42, 88 - stats.openInvoices)}%</strong>
            </div>
            <div className="meter"><div style={{ width: `${Math.max(42, 88 - stats.openInvoices)}%` }} /></div>
          </div>
        </section>

        <section className="panel status-panel">
          <header>
            <p className="kicker">Deal Quality</p>
            <h3>Invoice Status Distribution</h3>
          </header>
          <div className="status-bars">
            {statusMix.map((item) => (
              <div className="status-row" key={item.label}>
                <span>{item.label}</span>
                <div className={`status-bar ${item.tone}`}><div style={{ width: `${item.pct}%` }} /></div>
                <strong>{item.value}</strong>
              </div>
            ))}
          </div>
          <p className="muted tiny">
            {runtimeStatus === 'live' ? 'Source: live contract rows.' : 'Source: demo rows until contract is connected.'}
          </p>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-grid">
          <div className="footer-col">
            <p className="kicker">Product</p>
            <button type="button" onClick={() => scrollToSection('hero')}>Dashboard</button>
            <button type="button" onClick={() => scrollToSection('offers')}>Live Invoices</button>
            <button type="button" onClick={() => scrollToSection('contract')}>Contract Panel</button>
          </div>
          <div className="footer-col">
            <p className="kicker">Workflow</p>
            <button type="button" onClick={() => scrollToSection('milestones')}>Create Draft</button>
            <button type="button" onClick={() => scrollToSection('analytics')}>Liquidity Analytics</button>
            <span className="muted tiny">Visible deals: {visibleInvoices.length}</span>
          </div>
          <div className="footer-col">
            <p className="kicker">Community</p>
            <a href="https://x.com/satescrow" target="_blank" rel="noopener">X / Twitter</a>
            <a href="https://discord.gg/XPKX83yw" target="_blank" rel="noopener">Discord</a>
            <a href="https://t.me/+_oMz2BVklSFhYzY6" target="_blank" rel="noopener">Telegram</a>
          </div>
          <div className="footer-col">
            <p className="kicker">Support</p>
            <a href="https://faucet.opnet.org/" target="_blank" rel="noopener">Get test tBTC</a>
            <a href="https://opnet.org/" target="_blank" rel="noopener">OPNet</a>
            <span className="muted tiny">Invoice + Factoring Stack</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
