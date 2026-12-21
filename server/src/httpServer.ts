import { ApiController } from "./api";
import { WxAuth } from "./platform/WxAuth";
import { resolveToken } from "./platform/SessionStoreFactory";
import { serverConfig } from "./config";

/**
 * HTTP 入口骨架（Express/Koa 风格路由）。
 * 真实落地：npm i express 后把各方法挂到对应 POST 路由；这里给出控制器装配与鉴权流程。
 *
 * 鉴权约定（按优先级从高到低）：
 *   1. Authorization: Bearer <token>   — 登录签发的会话 token，服务端校验后取 openid
 *   2. X-Local-Openid                  — 本地开发旁路（必须同时 LOCAL_DEV=true 才启用；生产严禁打开）
 *   3. x-wx-code                       — wx.login 临时码，走 WxAuth.code2Session 换 openid
 *   4. 全缺 → 401 "未登录"
 */
export function createController(): ApiController {
    // 仓储按配置驱动；当前默认内存，切 cloud/mysql 时在此 new 对应实现
    return new ApiController();
}

const auth = new WxAuth(serverConfig.wx.appid, serverConfig.wx.secret);
const controller = createController();

/** 本地开发旁路开关：LOCAL_DEV=true 才允许 X-Local-Openid 头直接透传 openid */
const LOCAL_DEV = process.env.LOCAL_DEV?.toLowerCase() === "true";

/** 从请求解析 openid：token → 本地旁路 → wx code → 401 */
export async function resolveOpenid(headers: {
    ["x-wx-code"]?: string;
    ["authorization"]?: string;
    ["x-local-openid"]?: string;
}): Promise<string> {
    // 1. 会话 token
    if (headers.authorization) {
        const token = headers.authorization.replace(/^Bearer /, "").trim();
        const openid = await resolveToken(token);
        if (openid) return openid;
        throw new Error("会话已过期，请重新登录");
    }

    // 2. 本地开发旁路（必须显式 LOCAL_DEV=true，生产环境永远不启用）
    if (LOCAL_DEV && headers["x-local-openid"]) {
        const id = headers["x-local-openid"].trim();
        if (!id) throw new Error("X-Local-Openid 头为空");
        console.warn(`[local-dev] 旁路鉴权：openid=${id}`);
        return id;
    }

    // 3. 微信 code 换 openid
    if (headers["x-wx-code"]) {
        const session = await auth.code2Session(headers["x-wx-code"]);
        return session.openid;
    }

    throw new Error("未登录：缺少 code 或 token" + (LOCAL_DEV ? "（本地调试可加 LOCAL_DEV=true 并带 X-Local-Openid 头）" : ""));
}

/**
 * 路由表示例（落地 Express 时复制）：
 *
 * app.post("/api/login",        async (req,res) => { const openid=await resolveOpenid(req.headers); res.json(await controller.login(openid)); });
 * app.post("/api/sync",         async (req,res) => { const openid=await resolveOpenid(req.headers); res.json(await controller.sync(openid, req.body.archive)); });
 * app.post("/api/settle",       async (req,res) => { const openid=await resolveOpenid(req.headers); res.json(await controller.settle(openid, req.body)); });
 * app.post("/api/draw",         async (req,res) => { const openid=await resolveOpenid(req.headers); res.json(await controller.draw(openid, req.body.times)); });
 * app.post("/api/equip",        async (req,res) => { const openid=await resolveOpenid(req.headers); res.json(await controller.equip(openid, req.body.equipUid, req.body.heroUid)); });
 * app.post("/api/equip/unequip",async (req,res) => { const openid=await resolveOpenid(req.headers); res.json(await controller.unequip(openid, req.body.equipUid)); });
 * app.post("/api/equip/upgrade", async (req,res) => { const openid=await resolveOpenid(req.headers); res.json(await controller.upgradeEquip(openid, req.body.equipUid)); });
 * app.post("/api/rank/submit",  async (req,res) => { const openid=await resolveOpenid(req.headers); res.json(await controller.rankSubmit(openid, req.body.board, req.body.score)); });
 * app.get ("/api/rank/list",    async (req,res) => { const openid=await resolveOpenid(req.headers); res.json(await controller.rankList(openid, req.query.board, Number(req.query.limit))); });
 * app.post("/api/signin",       async (req,res) => { const openid=await resolveOpenid(req.headers); res.json(await controller.signIn(openid)); });
 * app.post("/api/achievement/claim", async (req,res) => { const openid=await resolveOpenid(req.headers); res.json(await controller.achievementClaim(openid, req.body.achId)); });
 * app.post("/api/activity/progress", async (req,res) => { const openid=await resolveOpenid(req.headers); res.json(await controller.activityProgress(openid, req.body.activityId, req.body.step)); });
 * app.post("/api/activity/claim",    async (req,res) => { const openid=await resolveOpenid(req.headers); res.json(await controller.activityClaim(openid, req.body.activityId)); });
 */
export { controller };
