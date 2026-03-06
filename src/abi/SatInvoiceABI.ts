import { ABIDataTypes } from '@btc-vision/transaction';
import { BitcoinAbiTypes } from 'opnet';
import type { BaseContractProperties, BitcoinInterfaceAbi, CallResult } from 'opnet';

export type GetStatsResult = CallResult<{
  totalInvoices: bigint;
  openInvoices: bigint;
  paidMilestones: bigint;
  disputedMilestones: bigint;
  tvlSats: bigint;
}>;

export type GetInvoicesCountResult = CallResult<{ count: bigint }>;

export type GetInvoiceResult = CallResult<{
  issuer: string;
  counterparty: string;
  totalAmount: bigint;
  status: number;
  createdAt: bigint;
  paidMilestones: number;
  milestones: number;
}>;

export type CreateInvoiceResult = CallResult<{ invoiceId: bigint }>;
export type ReleaseInvoiceResult = CallResult<Record<string, never>>;

export interface ISatInvoiceContract extends BaseContractProperties {
  getStats(): Promise<GetStatsResult>;
  getInvoicesCount(): Promise<GetInvoicesCountResult>;
  getInvoice(index: bigint): Promise<GetInvoiceResult>;
  createInvoice(counterparty: unknown, totalAmount: bigint, milestones: number): Promise<CreateInvoiceResult>;
  releaseInvoice(index: bigint): Promise<ReleaseInvoiceResult>;
}

export const SAT_INVOICE_ABI: BitcoinInterfaceAbi = [
  {
    name: 'getStats',
    constant: true,
    inputs: [],
    outputs: [
      { name: 'totalInvoices', type: ABIDataTypes.UINT256 },
      { name: 'openInvoices', type: ABIDataTypes.UINT256 },
      { name: 'paidMilestones', type: ABIDataTypes.UINT256 },
      { name: 'disputedMilestones', type: ABIDataTypes.UINT256 },
      { name: 'tvlSats', type: ABIDataTypes.UINT256 },
    ],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'getInvoicesCount',
    constant: true,
    inputs: [],
    outputs: [{ name: 'count', type: ABIDataTypes.UINT256 }],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'getInvoice',
    constant: true,
    inputs: [{ name: 'index', type: ABIDataTypes.UINT256 }],
    outputs: [
      { name: 'issuer', type: ABIDataTypes.ADDRESS },
      { name: 'counterparty', type: ABIDataTypes.ADDRESS },
      { name: 'totalAmount', type: ABIDataTypes.UINT256 },
      { name: 'status', type: ABIDataTypes.UINT8 },
      { name: 'createdAt', type: ABIDataTypes.UINT256 },
      { name: 'paidMilestones', type: ABIDataTypes.UINT8 },
      { name: 'milestones', type: ABIDataTypes.UINT8 },
    ],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'createInvoice',
    inputs: [
      { name: 'counterparty', type: ABIDataTypes.ADDRESS },
      { name: 'totalAmount', type: ABIDataTypes.UINT256 },
      { name: 'milestones', type: ABIDataTypes.UINT8 },
    ],
    outputs: [{ name: 'invoiceId', type: ABIDataTypes.UINT256 }],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'releaseInvoice',
    inputs: [{ name: 'index', type: ABIDataTypes.UINT256 }],
    outputs: [],
    type: BitcoinAbiTypes.Function,
  },
];
