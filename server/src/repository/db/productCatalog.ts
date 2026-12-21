/**
 * 商品/礼包目录骨架：定价与发货内容。
 * 正式环境可由配置表/运营后台下发；骨架内置示例商品，便于订单与发货链路联调。
 */

export type PayCurrency = "gold" | "soul" | "stamina";

export interface ProductReward {
    currency: PayCurrency;
    amount: number;
    /** 附加道具（碎片/体力药等），按业务扩展 */
    extra?: Record<string, number>;
}

export interface Product {
    productId: string;
    /** 展示名 */
    name: string;
    /** 支付金额（分） */
    amount: number;
    reward: ProductReward;
}

/** 内置商品目录（骨架示例） */
export const PRODUCT_CATALOG: Record<string, Product> = {
    "pack_gold_small": {
        productId: "pack_gold_small", name: "小金袋", amount: 600,
        reward: { currency: "gold", amount: 600 },
    },
    "pack_soul": {
        productId: "pack_soul", name: "将魂礼包", amount: 1200,
        reward: { currency: "soul", amount: 30 },
    },
    "pack_stamina": {
        productId: "pack_stamina", name: "体力补给", amount: 300,
        reward: { currency: "stamina", amount: 12 },
    },
};

export function getProduct(productId: string): Product | undefined {
    return PRODUCT_CATALOG[productId];
}

/** 广告激励位配置：adUnit → 可发放奖励（服务端按此复核，不采信客户端金额） */
export interface AdUnit {
    adUnit: string;
    /** 微信广告位 ID（正式环境填真实 adUnitId） */
    adUnitId: string;
    reward: ProductReward;
}

/** 内置广告位（骨架示例） */
export const AD_UNITS: Record<string, AdUnit> = {
    "stamina_refill": {
        adUnit: "stamina_refill", adUnitId: "",
        reward: { currency: "stamina", amount: 5 },
    },
    "revive": {
        adUnit: "revive", adUnitId: "",
        reward: { currency: "gold", amount: 100 },
    },
    "soul_ad": {
        adUnit: "soul_ad", adUnitId: "",
        reward: { currency: "soul", amount: 5 },
    },
};

/** 按广告位取配置；未配置返回 undefined，服务端拒绝发放 */
export function getAdUnit(adUnit: string): AdUnit | undefined {
    return AD_UNITS[adUnit];
}
