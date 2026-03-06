import { Address, AddressMap } from '@btc-vision/transaction';
import { CallResult, OPNetEvent, IOP_NETContract } from 'opnet';

// ------------------------------------------------------------------
// Event Definitions
// ------------------------------------------------------------------

// ------------------------------------------------------------------
// Call Results
// ------------------------------------------------------------------

/**
 * @description Represents the result of the getStats function call.
 */
export type GetStats = CallResult<
    {
        totalInvoices: bigint;
        openInvoices: bigint;
        paidMilestones: bigint;
        disputedMilestones: bigint;
        tvlSats: bigint;
    },
    OPNetEvent<never>[]
>;

/**
 * @description Represents the result of the getInvoicesCount function call.
 */
export type GetInvoicesCount = CallResult<
    {
        count: bigint;
    },
    OPNetEvent<never>[]
>;

/**
 * @description Represents the result of the getInvoice function call.
 */
export type GetInvoice = CallResult<
    {
        issuer: Address;
        counterparty: Address;
        totalAmount: bigint;
        status: number;
        createdAt: bigint;
        paidMilestones: number;
        milestones: number;
    },
    OPNetEvent<never>[]
>;

/**
 * @description Represents the result of the createInvoice function call.
 */
export type CreateInvoice = CallResult<
    {
        invoiceId: bigint;
    },
    OPNetEvent<never>[]
>;

/**
 * @description Represents the result of the releaseInvoice function call.
 */
export type ReleaseInvoice = CallResult<{}, OPNetEvent<never>[]>;

// ------------------------------------------------------------------
// ISatInvoice
// ------------------------------------------------------------------
export interface ISatInvoice extends IOP_NETContract {
    getStats(): Promise<GetStats>;
    getInvoicesCount(): Promise<GetInvoicesCount>;
    getInvoice(index: bigint): Promise<GetInvoice>;
    createInvoice(
        counterparty: Address,
        totalAmount: bigint,
        milestones: number,
    ): Promise<CreateInvoice>;
    releaseInvoice(index: bigint): Promise<ReleaseInvoice>;
}
