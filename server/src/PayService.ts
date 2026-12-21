import { PlayerArchive } from "./types";
import { ArchiveStore } from "./ArchiveStore";
import { PayRepository } from "./repository/PayRepository";
import { getProduct, getAdUnit, ProductReward } from "./repository/db/productCatalog";

/** 订单支付超时阈值：创建后 15 分钟未支付自动关单 */
const ORDER_TIMEOUT_MS = 15 * 60 * 1000;

/**
 * 付费与广告激励服务骨架：
 *  - 创建订单：校验商品目录，生成业务订单号；
 *  - 支付回调：验签通过后 markPaid → 发货（幂等），货币入账存档；
 *  - 广告激励：幂等键防重复到账，发放体力/金币等奖励；
 *  - 超时关单与对账补偿：定时扫描未支付订单关单、补发货已支付未发货订单。
 * 验签细节对接微信支付回调时补充；骨架状态机与幂等已就位。
 */
export class PayService {
    private static repo = new PayRepository();

    /** 创建订单 */
    static async createOrder(openid: string, productId: string): Promise<{ ok: boolean; message?: string; orderNo?: string; amount?: number }> {
        const product = getProduct(productId);
        if (!product) return { ok: false, message: "商品不存在" };

        const orderNo = `OD${Date.now()}${Math.floor(Math.random() * 1e6)}`;
        await this.repo.create({
            orderNo, openid, productId: product.productId,
            amount: product.amount, currency: product.reward.currency,
            reward: product.reward, status: "created",
            wxOrderNo: null, paidAt: null, deliveredAt: null,
        });
        return { ok: true, orderNo, amount: product.amount };
    }

    /**
     * 支付回调发货。验签通过后调用；幂等：重复回调不重复入账。
     * TODO(对接微信支付)：入口先校验回调签名（微信支付 V3 通知验签），核对金额/商品与订单一致，
     * 再进入本方法；当前骨架以 wxOrderNo 占位，未做签名校验。
     * @returns 发货结果；已发货返回 ok=true 且 delivered=true
     */
    static async handlePayCallback(openid: string, orderNo: string, wxOrderNo: string): Promise<{ ok: boolean; message: string; delivered: boolean }> {
        const order = await this.repo.get(orderNo);
        if (!order || order.openid !== openid) return { ok: false, message: "订单不存在", delivered: false };
        if (order.status === "delivered") return { ok: true, message: "已发货", delivered: true };

        await this.repo.markPaid(orderNo, wxOrderNo);
        const delivered = await this.repo.markDelivered(orderNo);
        if (!delivered) return { ok: false, message: "发货状态更新失败", delivered: false };

        // 入账：发货内容写入玩家存档
        const archive = await this.loadArchive(openid);
        if (archive && order.reward) {
            this.grantReward(archive, order.reward);
            ArchiveStore.save(archive);
        }
        return { ok: true, message: "ok", delivered: true };
    }

    /** 广告激励发放（幂等键去重；奖励以服务端广告位配置为准，不采信客户端金额） */
    static async grantAdReward(openid: string, adUnit: string, _clientReward: ProductReward, idemKey: string): Promise<{ ok: boolean; message: string; granted: boolean }> {
        const cfg = getAdUnit(adUnit);
        if (!cfg) return { ok: false, message: "广告位未配置", granted: false };
        if (!idemKey) return { ok: false, message: "缺少幂等键", granted: false };
        if (await this.repo.adRewardGranted(openid, adUnit, idemKey)) {
            return { ok: true, message: "奖励已发放", granted: true };
        }
        const archive = await this.loadArchive(openid);
        if (!archive) return { ok: false, message: "存档不存在", granted: false };

        this.grantReward(archive, cfg.reward);
        ArchiveStore.save(archive);
        await this.repo.grantAdReward(openid, adUnit, cfg.reward, idemKey);
        return { ok: true, message: "ok", granted: true };
    }

    /** 定时扫描：关闭超过阈值仍未支付的订单，返回被关单数 */
    static async closeTimeoutOrders(): Promise<number> {
        const closed = await this.repo.closeTimeout(Date.now() - ORDER_TIMEOUT_MS);
        return closed.length;
    }

    /**
     * 对账补偿：把已支付但未发货的订单重新发货（幂等）。
     * 用于回调丢失/发货失败后的兜底；重复补偿不会重复入账。
     * @returns 本次成功补发的订单数
     */
    static async reconcilePendingDeliver(): Promise<number> {
        const pending = await this.repo.listPendingDeliver();
        let delivered = 0;
        for (const order of pending) {
            const ok = await this.repo.markDelivered(order.orderNo);
            if (!ok) continue;
            const archive = await this.loadArchive(order.openid);
            if (archive && order.reward) {
                this.grantReward(archive, order.reward);
                ArchiveStore.save(archive);
            }
            delivered++;
        }
        return delivered;
    }

    /** 奖励入账：货币加账；附加道具预留扩展 */
    private static grantReward(archive: PlayerArchive, reward: ProductReward): void {
        ArchiveStore.addCurrency(archive, reward.currency, reward.amount);
        if (reward.extra) {
            // 骨架：碎片/道具入账可在此扩展；当前仅记货币
        }
    }

    private static async loadArchive(openid: string): Promise<PlayerArchive | undefined> {
        return ArchiveStore.get(openid);
    }
}
