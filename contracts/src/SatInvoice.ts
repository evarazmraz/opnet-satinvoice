import { u256 } from '@btc-vision/as-bignum/assembly';
import {
    Address,
    Blockchain,
    BytesWriter,
    Calldata,
    OP_NET,
    Revert,
    SafeMath,
    StoredAddress,
    StoredU256,
    U256_BYTE_LENGTH,
} from '@btc-vision/btc-runtime/runtime';
import { EMPTY_POINTER } from '@btc-vision/btc-runtime/runtime/math/bytes';

const totalInvoicesPointer: u16 = Blockchain.nextPointer;

const INVOICES_BASE_POINTER: u16 = 240;
const INVOICE_SLOTS: u16 = 7;
const MAX_INVOICES: u32 = 128;

const STATUS_DRAFT: u8 = 0;
const STATUS_ACTIVE: u8 = 1;
const STATUS_PAID: u8 = 2;
const STATUS_DISPUTED: u8 = 3;

@final
export class SatInvoice extends OP_NET {
    private readonly totalInvoices: StoredU256;

    public constructor() {
        super();
        this.totalInvoices = new StoredU256(totalInvoicesPointer, EMPTY_POINTER);
    }

    public override onDeployment(_: Calldata): void {
        this.totalInvoices.value = u256.Zero;

        const issuer: Address = Blockchain.contractDeployer;
        const counterparty: Address = Blockchain.contractAddress;
        const blockNow: u32 = <u32>Blockchain.block.number;

        this.seedInvoice(issuer, counterparty, u256.fromU32(12_500_000), STATUS_ACTIVE, 1, 3, blockNow);
        this.seedInvoice(issuer, counterparty, u256.fromU32(8_100_000), STATUS_PAID, 2, 2, blockNow);
        this.seedInvoice(issuer, counterparty, u256.fromU32(5_400_000), STATUS_DISPUTED, 2, 4, blockNow);
    }

    private invoicePointer(index: u32, fieldOffset: u16): u16 {
        return INVOICES_BASE_POINTER + <u16>(index * INVOICE_SLOTS) + fieldOffset;
    }

    private invoiceIssuer(index: u32): StoredAddress {
        return new StoredAddress(this.invoicePointer(index, 0));
    }

    private invoiceCounterparty(index: u32): StoredAddress {
        return new StoredAddress(this.invoicePointer(index, 1));
    }

    private invoiceAmount(index: u32): StoredU256 {
        return new StoredU256(this.invoicePointer(index, 2), EMPTY_POINTER);
    }

    private invoiceStatus(index: u32): StoredU256 {
        return new StoredU256(this.invoicePointer(index, 3), EMPTY_POINTER);
    }

    private invoiceCreatedAt(index: u32): StoredU256 {
        return new StoredU256(this.invoicePointer(index, 4), EMPTY_POINTER);
    }

    private invoicePaidMilestones(index: u32): StoredU256 {
        return new StoredU256(this.invoicePointer(index, 5), EMPTY_POINTER);
    }

    private invoiceMilestones(index: u32): StoredU256 {
        return new StoredU256(this.invoicePointer(index, 6), EMPTY_POINTER);
    }

    private ensureIndexExists(index: u32): void {
        if (index >= this.totalInvoices.value.toU32()) {
            throw new Revert('Invoice index out of bounds');
        }
    }

    private seedInvoice(
        issuer: Address,
        counterparty: Address,
        amount: u256,
        status: u8,
        paidMilestones: u8,
        milestones: u8,
        blockNow: u32,
    ): void {
        const index: u32 = this.totalInvoices.value.toU32();
        if (index >= MAX_INVOICES) {
            return;
        }

        this.invoiceIssuer(index).value = issuer;
        this.invoiceCounterparty(index).value = counterparty;
        this.invoiceAmount(index).value = amount;
        this.invoiceStatus(index).value = u256.fromU32(status);
        this.invoiceCreatedAt(index).value = u256.fromU32(blockNow);
        this.invoicePaidMilestones(index).value = u256.fromU32(paidMilestones);
        this.invoiceMilestones(index).value = u256.fromU32(milestones);

        this.totalInvoices.value = u256.fromU32(index + 1);
    }

    @method()
    @returns(
        { name: 'totalInvoices', type: ABIDataTypes.UINT256 },
        { name: 'openInvoices', type: ABIDataTypes.UINT256 },
        { name: 'paidMilestones', type: ABIDataTypes.UINT256 },
        { name: 'disputedMilestones', type: ABIDataTypes.UINT256 },
        { name: 'tvlSats', type: ABIDataTypes.UINT256 },
    )
    public getStats(_: Calldata): BytesWriter {
        const count: u32 = this.totalInvoices.value.toU32();

        let openInvoices: u32 = 0;
        let paidMilestones: u32 = 0;
        let disputedMilestones: u32 = 0;
        let tvlSats: u256 = u256.Zero;

        for (let i: u32 = 0; i < count; i++) {
            const status: u8 = <u8>this.invoiceStatus(i).value.toU32();
            const amount: u256 = this.invoiceAmount(i).value;
            const paid: u32 = this.invoicePaidMilestones(i).value.toU32();

            paidMilestones += paid;

            if (status == STATUS_ACTIVE) {
                openInvoices++;
                tvlSats = SafeMath.add(tvlSats, amount);
            } else if (status == STATUS_DISPUTED) {
                disputedMilestones++;
            }
        }

        const w = new BytesWriter(U256_BYTE_LENGTH * 5);
        w.writeU256(u256.fromU32(count));
        w.writeU256(u256.fromU32(openInvoices));
        w.writeU256(u256.fromU32(paidMilestones));
        w.writeU256(u256.fromU32(disputedMilestones));
        w.writeU256(tvlSats);
        return w;
    }

    @method()
    @returns({ name: 'count', type: ABIDataTypes.UINT256 })
    public getInvoicesCount(_: Calldata): BytesWriter {
        const w = new BytesWriter(U256_BYTE_LENGTH);
        w.writeU256(this.totalInvoices.value);
        return w;
    }

    @method({ name: 'index', type: ABIDataTypes.UINT256 })
    @returns(
        { name: 'issuer', type: ABIDataTypes.ADDRESS },
        { name: 'counterparty', type: ABIDataTypes.ADDRESS },
        { name: 'totalAmount', type: ABIDataTypes.UINT256 },
        { name: 'status', type: ABIDataTypes.UINT8 },
        { name: 'createdAt', type: ABIDataTypes.UINT256 },
        { name: 'paidMilestones', type: ABIDataTypes.UINT8 },
        { name: 'milestones', type: ABIDataTypes.UINT8 },
    )
    public getInvoice(calldata: Calldata): BytesWriter {
        const index: u32 = calldata.readU256().toU32();
        this.ensureIndexExists(index);

        const w = new BytesWriter(U256_BYTE_LENGTH * 4 + 3);
        w.writeAddress(this.invoiceIssuer(index).value);
        w.writeAddress(this.invoiceCounterparty(index).value);
        w.writeU256(this.invoiceAmount(index).value);
        w.writeU8(<u8>this.invoiceStatus(index).value.toU32());
        w.writeU256(this.invoiceCreatedAt(index).value);
        w.writeU8(<u8>this.invoicePaidMilestones(index).value.toU32());
        w.writeU8(<u8>this.invoiceMilestones(index).value.toU32());
        return w;
    }

    @method(
        { name: 'counterparty', type: ABIDataTypes.ADDRESS },
        { name: 'totalAmount', type: ABIDataTypes.UINT256 },
        { name: 'milestones', type: ABIDataTypes.UINT8 },
    )
    @returns({ name: 'invoiceId', type: ABIDataTypes.UINT256 })
    public createInvoice(calldata: Calldata): BytesWriter {
        const counterparty: Address = calldata.readAddress();
        const totalAmount: u256 = calldata.readU256();
        const milestones: u8 = calldata.readU8();

        if (counterparty.isZero()) {
            throw new Revert('Counterparty required');
        }
        if (totalAmount == u256.Zero) {
            throw new Revert('Amount must be > 0');
        }
        if (milestones == 0 || milestones > 10) {
            throw new Revert('Milestones must be 1..10');
        }

        const index: u32 = this.totalInvoices.value.toU32();
        if (index >= MAX_INVOICES) {
            throw new Revert('Max invoices reached');
        }

        this.invoiceIssuer(index).value = Blockchain.tx.sender;
        this.invoiceCounterparty(index).value = counterparty;
        this.invoiceAmount(index).value = totalAmount;
        this.invoiceStatus(index).value = u256.fromU32(STATUS_ACTIVE);
        this.invoiceCreatedAt(index).value = u256.fromU32(<u32>Blockchain.block.number);
        this.invoicePaidMilestones(index).value = u256.Zero;
        this.invoiceMilestones(index).value = u256.fromU32(milestones);

        this.totalInvoices.value = u256.fromU32(index + 1);

        const w = new BytesWriter(U256_BYTE_LENGTH);
        w.writeU256(u256.fromU32(index));
        return w;
    }

    @method({ name: 'index', type: ABIDataTypes.UINT256 })
    public releaseInvoice(calldata: Calldata): BytesWriter {
        const index: u32 = calldata.readU256().toU32();
        this.ensureIndexExists(index);

        const sender: Address = Blockchain.tx.sender;
        const issuer: Address = this.invoiceIssuer(index).value;
        const counterparty: Address = this.invoiceCounterparty(index).value;

        if (sender != issuer && sender != counterparty) {
            throw new Revert('Only issuer or counterparty can release invoice');
        }

        const status: u8 = <u8>this.invoiceStatus(index).value.toU32();
        if (status != STATUS_ACTIVE) {
            throw new Revert('Invoice must be active');
        }

        this.invoiceStatus(index).value = u256.fromU32(STATUS_PAID);
        this.invoicePaidMilestones(index).value = this.invoiceMilestones(index).value;

        return new BytesWriter(0);
    }
}
