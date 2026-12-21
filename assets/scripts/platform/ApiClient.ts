import { SaveData } from "../save/SaveData";

/**
 * 客户端 API 适配层：统一封装登录、同步、结算、抽卡、装备、排行、签到、成就、活动请求。
 * 落地 6.2：baseUrl 指向云函数 HTTP 触发地址或自建服务；请求带 wx.login 临时 code 换 openid。
 * 骨架在无网络时回退本地操作，便于单机联调。
 */
export class ApiClient {
    private baseUrl: string;
    private code = "";
    private token = "";

    constructor(baseUrl = "") {
        this.baseUrl = baseUrl;
    }

    /** 登录成功后保存会话 token，后续请求优先带 Authorization */
    public setToken(token: string): void { this.token = token; }

    /** 启动时 wx.login 取临时 code 留存 */
    public async refreshCode(): Promise<void> {
        // @ts-ignore 微信环境
        if (typeof wx !== "undefined") {
            return new Promise((resolve) => {
                wx.login({ success: (r) => { this.code = r.code; resolve(); }, fail: () => resolve() });
            });
        }
    }

    private async request<T>(action: string, payload: unknown): Promise<T> {
        if (!this.baseUrl) throw new Error("未配置服务端地址，走本地模式");
        // @ts-ignore 微信环境
        if (typeof wx !== "undefined") {
            return new Promise((resolve, reject) => {
                const header: Record<string, string> = {};
                if (this.token) header["Authorization"] = `Bearer ${this.token}`;
                wx.request({
                    url: `${this.baseUrl}/api/${action}`,
                    method: "POST",
                    data: { code: this.code, payload },
                    header,
                    success: (res) => {
                        const body = res.data as { ok: boolean; data?: T; message?: string };
                        body.ok ? resolve(body.data!) : reject(new Error(body.message));
                    },
                    fail: () => reject(new Error("网络请求失败")),
                });
            });
        }
        throw new Error("非微信环境");
    }

    login() { return this.request<{ archive: SaveData; token: string }>("login", {}); }
    sync(archive: SaveData) { return this.request<{ archive: SaveData; conflict?: boolean }>("sync", { archive }); }
    settle(report: unknown) { return this.request<{ stars: number; gold: number }>("settle", report); }
    draw(times: 1 | 10) { return this.request<unknown>("draw", { times }); }
    equip(equipUid: string, heroUid: string) { return this.request<unknown>("equip", { equipUid, heroUid }); }
    unequip(equipUid: string) { return this.request<unknown>("unequip", { equipUid }); }
    upgradeEquip(equipUid: string) { return this.request<{ level: number }>("upgradeEquip", { equipUid }); }
    rankList(board: string, limit = 50) { return this.request<{ list: unknown[]; myRank: number }>("rankList", { board, limit }); }
    achievementList() { return this.request<{ list: unknown[] }>("achievementList", {}); }
    rankSubmit(board: string, score: number) { return this.request<{ score: number }>("rankSubmit", { board, score }); }
    signIn() { return this.request<{ reward: unknown }>("signIn", {}); }
    achievementClaim(achId: string) { return this.request<unknown>("achievementClaim", { achId }); }
    activityProgress(activityId: string, step: number) { return this.request<unknown>("activityProgress", { activityId, step }); }
    activityClaim(activityId: string) { return this.request<unknown>("activityClaim", { activityId }); }

    /** 历史结算榜单（周期落库记录） */
    rankRecordList(board: string, period: string, periodKey?: string) {
        return this.request<{ list: unknown[] }>("rankRecordList", { board, period, periodKey });
    }

    /** 创建付费订单 */
    payCreate(productId: string) { return this.request<{ orderNo: string; amount: number }>("payCreate", { productId }); }
    /** 支付回调发货 */
    payCallback(orderNo: string, wxOrderNo: string) { return this.request<unknown>("payCallback", { orderNo, wxOrderNo }); }
    /** 广告激励发放 */
    adReward(adUnit: string, reward: { currency: "gold" | "soul" | "stamina"; amount: number }, idemKey: string) {
        return this.request<unknown>("adReward", { adUnit, reward, idemKey });
    }

    /** 远程配置拉取（按本地版本判断是否更新） */
    configPull(clientVersion: number) {
        return this.request<{ version: number; configs: Record<string, unknown[]> }>("configPull", { clientVersion }) as Promise<{ version: number; configs?: Record<string, unknown[]> }>;
    }

    /** 客户端事件上报（性能告警/异常） */
    clientTrack(event: string, payload: Record<string, unknown>, ts?: number) {
        return this.request<unknown>("clientTrack", { event, payload, ts });
    }
}
