import { ABIDataTypes } from '@btc-vision/transaction';
import type { Address as TxAddress } from '@btc-vision/transaction';
import { BitcoinAbiTypes } from 'opnet';
import type { BitcoinInterfaceAbi } from 'opnet';
import type { CallResult } from 'opnet';
import type { OPNetEvent } from 'opnet';
import type { BaseContractProperties } from 'opnet';

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export type DealCreatedEvent = {
  readonly dealId: bigint;
  readonly buyer: string;
  readonly seller: string;
  readonly amount: bigint;
};

export type DealReleasedEvent = {
  readonly dealId: bigint;
  readonly releasedBy: string;
};

export type DealDisputedEvent = {
  readonly dealId: bigint;
  readonly disputedBy: string;
};

export type DealResolvedEvent = {
  readonly dealId: bigint;
  readonly winner: string;
  readonly resolvedBy: string;
};

// ---------------------------------------------------------------------------
// Call Results
// ---------------------------------------------------------------------------

export type GetDealResult = CallResult<{
  buyer: TxAddress;
  seller: TxAddress;
  arbiter: TxAddress;
  amount: bigint;
  status: bigint;
  createdAt: bigint;
}>;

export type GetTotalDealsResult = CallResult<{ total: bigint }>;
export type GetNextDealIdResult = CallResult<{ nextId: bigint }>;
export type GetFeeRateResult = CallResult<{ feeRate: bigint }>;

export type CreateDealResult = CallResult<
  { dealId: bigint },
  OPNetEvent<DealCreatedEvent>[]
>;

export type ReleaseFundsResult = CallResult<
  Record<string, never>,
  OPNetEvent<DealReleasedEvent>[]
>;

export type DisputeDealResult = CallResult<
  Record<string, never>,
  OPNetEvent<DealDisputedEvent>[]
>;

export type ResolveDisputeResult = CallResult<
  Record<string, never>,
  OPNetEvent<DealResolvedEvent>[]
>;

export interface AddressLike {
  equals: (...args: any[]) => boolean; // eslint-disable-line @typescript-eslint/no-explicit-any
}

// ---------------------------------------------------------------------------
// Contract Interface
// ---------------------------------------------------------------------------

export interface ISatEscrowContract extends BaseContractProperties {
  // Read-only
  getDeal(dealId: bigint): Promise<GetDealResult>;
  getTotalDeals(): Promise<GetTotalDealsResult>;
  getNextDealId(): Promise<GetNextDealIdResult>;
  getFeeRate(): Promise<GetFeeRateResult>;

  // Write
  createDeal(seller: AddressLike, arbiter: AddressLike, amount: bigint): Promise<CreateDealResult>;
  releaseFunds(dealId: bigint): Promise<ReleaseFundsResult>;
  disputeDeal(dealId: bigint): Promise<DisputeDealResult>;
  resolveDispute(dealId: bigint, favorBuyer: boolean): Promise<ResolveDisputeResult>;
}

// ---------------------------------------------------------------------------
// ABI Definition
// ---------------------------------------------------------------------------

export const SAT_ESCROW_ABI: BitcoinInterfaceAbi = [
  // ---- Read-only functions ----
  {
    name: 'getDeal',
    constant: true,
    inputs: [{ name: 'dealId', type: ABIDataTypes.UINT256 }],
    outputs: [
      { name: 'buyer', type: ABIDataTypes.ADDRESS },
      { name: 'seller', type: ABIDataTypes.ADDRESS },
      { name: 'arbiter', type: ABIDataTypes.ADDRESS },
      { name: 'amount', type: ABIDataTypes.UINT256 },
      { name: 'status', type: ABIDataTypes.UINT256 },
      { name: 'createdAt', type: ABIDataTypes.UINT256 },
    ],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'getTotalDeals',
    constant: true,
    inputs: [],
    outputs: [{ name: 'total', type: ABIDataTypes.UINT256 }],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'getNextDealId',
    constant: true,
    inputs: [],
    outputs: [{ name: 'nextId', type: ABIDataTypes.UINT256 }],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'getFeeRate',
    constant: true,
    inputs: [],
    outputs: [{ name: 'feeRate', type: ABIDataTypes.UINT256 }],
    type: BitcoinAbiTypes.Function,
  },

  // ---- Write functions ----
  {
    name: 'createDeal',
    inputs: [
      { name: 'seller', type: ABIDataTypes.ADDRESS },
      { name: 'arbiter', type: ABIDataTypes.ADDRESS },
      { name: 'amount', type: ABIDataTypes.UINT256 },
    ],
    outputs: [{ name: 'dealId', type: ABIDataTypes.UINT256 }],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'releaseFunds',
    inputs: [{ name: 'dealId', type: ABIDataTypes.UINT256 }],
    outputs: [],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'disputeDeal',
    inputs: [{ name: 'dealId', type: ABIDataTypes.UINT256 }],
    outputs: [],
    type: BitcoinAbiTypes.Function,
  },
  {
    name: 'resolveDispute',
    inputs: [
      { name: 'dealId', type: ABIDataTypes.UINT256 },
      { name: 'favorBuyer', type: ABIDataTypes.BOOL },
    ],
    outputs: [],
    type: BitcoinAbiTypes.Function,
  },

  // ---- Events ----
  {
    name: 'DealCreated',
    type: BitcoinAbiTypes.Event,
    values: [
      { name: 'dealId', type: ABIDataTypes.UINT256 },
      { name: 'buyer', type: ABIDataTypes.ADDRESS },
      { name: 'seller', type: ABIDataTypes.ADDRESS },
      { name: 'amount', type: ABIDataTypes.UINT256 },
    ],
  },
  {
    name: 'DealReleased',
    type: BitcoinAbiTypes.Event,
    values: [
      { name: 'dealId', type: ABIDataTypes.UINT256 },
      { name: 'releasedBy', type: ABIDataTypes.ADDRESS },
    ],
  },
  {
    name: 'DealDisputed',
    type: BitcoinAbiTypes.Event,
    values: [
      { name: 'dealId', type: ABIDataTypes.UINT256 },
      { name: 'disputedBy', type: ABIDataTypes.ADDRESS },
    ],
  },
  {
    name: 'DealResolved',
    type: BitcoinAbiTypes.Event,
    values: [
      { name: 'dealId', type: ABIDataTypes.UINT256 },
      { name: 'winner', type: ABIDataTypes.ADDRESS },
      { name: 'resolvedBy', type: ABIDataTypes.ADDRESS },
    ],
  },
];
