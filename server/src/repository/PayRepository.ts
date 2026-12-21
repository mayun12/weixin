import { getPool } from "./db/pool";
import { ProductReward } from "./db/productCatalog";

/** 订单状态机：created → paid → delivered；closed / failed 为终态 */
export type OrderStatus = "created" | "paid" | "delivered" | "closed" | "failed";

export interface OrderRecord {
    orderNo: string;
    openid: string;
    productId: string;
    amount: number;
    currency: string;
    reward: ProductReward | null;
    status: OrderStatus;
    wxOrderNo: string | null;
    paidAt: number | null;
    deliveredAt: number | null;
}

/**
 * 付费订单仓储：订单创建、支付回调更新、发货幂等。
 * 骨架直写 MySQL；并发发货靠状态条件更新 + 唯一订单号保证幂等。
 */
export class PayRepository {

    /** 创建订单（状态 created） */
    async create(order: OrderRecord): Promise<void> {
        const conn = await getPool().getConnection();
        try {
            await conn.execute(
                `INSERT INTO pay_order
                   (order_no,openid,product_id,amount,currency,reward,status,wx_order_no,paid_at,delivered_at,created_at,updated_at)
                 VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
                [order.orderNo, order.openid, order.productId, order.amount, order.currency,
                 JSON.stringify(order.reward ?? null), order.status, order.wxOrderNo,
                 order.paidAt, order.deliveredAt, Date.now(), Date.now()]
            );
        } finally {
            conn.release();
        }
    }

    async get(orderNo: string): Promise<OrderRecord | null> {
        const conn = await getPool().getConnection();
        try {
            const [rows] = await conn.execute(
                `SELECT * FROM pay_order WHERE order_no = ?`, [orderNo]
            );
            const row = (rows as any[])[0];
            return row ? this.toRecord(row) : null;
        } finally {
            conn.release();
        }
    }

    /** 标记已支付（仅 created → paid），返回是否成功；回调重复调用不重复置 paid */
    async markPaid(orderNo: string, wxOrderNo: string): Promise<boolean> {
        const conn = await getPool().getConnection();
        try {
            const [res] = await conn.execute(
                `UPDATE pay_order SET status='paid', wx_order_no=?, paid_at=?, updated_at=?
                 WHERE order_no=? AND status='created'`,
                [wxOrderNo, Date.now(), Date.now(), orderNo]
            );
            return (res as any).affectedRows > 0;
        } finally {
            conn.release();
        }
    }

    /** 标记已发货（仅 paid → delivered），幂等：已 delivered 直接返回成功 */
    async markDelivered(orderNo: string): Promise<boolean> {
        const conn = await getPool().getConnection();
        try {
            const [res] = await conn.execute(
                `UPDATE pay_order SET status='delivered', delivered_at=?, updated_at=?
                 WHERE order_no=? AND status IN ('paid','delivered')`,
                [Date.now(), Date.now(), orderNo]
            );
            return (res as any).affectedRows > 0;
        } finally {
            conn.release();
        }
    }

    /**
     * 关闭超时未支付的 created 订单（created → closed）。
     * @param beforeTs 早于该时间戳（毫秒）的未支付订单视为超时
     * @returns 被关闭的订单号列表
     */
    async closeTimeout(beforeTs: number): Promise<string[]> {
        const conn = await getPool().getConnection();
        try {
            const [rows] = await conn.execute(
                `SELECT order_no FROM pay_order WHERE status='created' AND created_at < ?`,
                [beforeTs]
            );
            const orders = (rows as any[]).map((r) => r.order_no);
            if (orders.length === 0) return [];
            await conn.execute(
                `UPDATE pay_order SET status='closed', updated_at=? WHERE status='created' AND created_at < ?`,
                [Date.now(), beforeTs]
            );
            return orders;
        } finally {
            conn.release();
        }
    }

    /** 查询已支付未发货（paid）的订单，供对账补偿扫描 */
    async listPendingDeliver(): Promise<OrderRecord[]> {
        const conn = await getPool().getConnection();
        try {
            const [rows] = await conn.execute(
                `SELECT * FROM pay_order WHERE status='paid' ORDER BY paid_at ASC`
            );
            return (rows as any[]).map((r) => this.toRecord(r));
        } finally {
            conn.release();
        }
    }

    /** 广告激励是否已发放（幂等键去重） */
    async adRewardGranted(openid: string, adUnit: string, idemKey: string): Promise<boolean> {
        const conn = await getPool().getConnection();
        try {
            const [rows] = await conn.execute(
                `SELECT id FROM ad_reward WHERE openid=? AND ad_unit=? AND idem_key=?`,
                [openid, adUnit, idemKey]
            );
            return (rows as any[]).length > 0;
        } finally {
            conn.release();
        }
    }

    /** 记录广告激励发放 */
    async grantAdReward(openid: string, adUnit: string, reward: ProductReward, idemKey: string): Promise<void> {
        const conn = await getPool().getConnection();
        try {
            await conn.execute(
                `INSERT INTO ad_reward (openid,ad_unit,reward,idem_key,granted_at) VALUES (?,?,?,?,?)`,
                [openid, adUnit, JSON.stringify(reward), idemKey, Date.now()]
            );
        } finally {
            conn.release();
        }
    }

    private toRecord(row: any): OrderRecord {
        return {
            orderNo: row.order_no, openid: row.openid, productId: row.product_id,
            amount: Number(row.amount), currency: row.currency,
            reward: row.reward ? JSON.parse(row.reward) : null,
            status: row.status, wxOrderNo: row.wx_order_no,
            paidAt: row.paid_at ? Number(row.paid_at) : null,
            deliveredAt: row.delivered_at ? Number(row.delivered_at) : null,
        };
    }
}
