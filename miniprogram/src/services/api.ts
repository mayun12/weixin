import Taro from "@tarojs/taro";
import { getToken, clearToken } from "./session";

/**
 * API 基础地址
 *
 * | 环境 | 值 |
 * |---|---|
 * | 本地开发（微信开发者工具里关掉域名校验） | http://127.0.0.1:3000 |
 * | 内网穿透（ngrok / cpolar） | https://xxx.ngrok-free.app |
 * | 生产 | 你自己的 HTTPS 域名 |
 */
export const API_BASE =
  (process.env.NODE_ENV === "development"
    ? "http://127.0.0.1:3000"
    : "https://api.example.com");

export interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  message?: string;
  code?: number;
}

export class ApiError extends Error {
  constructor(public code: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * 统一 POST 入口（服务端所有接口都是 POST + JSON body）。
 * 自动带 Authorization 头、处理 token 过期、抛出结构化错误。
 * @param extraHeaders 额外头（比如登录时的 x-wx-code / X-Local-Openid）
 */
export async function post<T>(
  path: string,
  body: unknown = {},
  extraHeaders: Record<string, string> = {}
): Promise<T> {
  const token = getToken();
  const authHeader = token ? { Authorization: `Bearer ${token}` } : {};

  try {
    const res = await Taro.request({
      url: `${API_BASE}${path}`,
      method: "POST",
      data: body as Record<string, unknown>,
      header: { "Content-Type": "application/json", ...authHeader, ...extraHeaders }
    });

    const json = res.data as ApiResponse<T>;

    // 401 → token 失效，清掉让上层跳登录
    if (res.statusCode === 401 || (json && json.code === 401)) {
      clearToken();
      throw new ApiError(401, json?.message || "登录已过期，请重新登录");
    }

    if (!json.ok) {
      throw new ApiError(json.code ?? res.statusCode, json.message || "请求失败");
    }

    return json.data as T;
  } catch (e) {
    // Taro.request 的网络错误（服务端没返回）
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, e instanceof Error ? e.message : "网络异常，请稍后重试");
  }
}

// ========== 登录 ==========

export interface LoginResult {
  archive: unknown;
  token: string;
}

/**
 * 微信小程序登录：
 *   1. Taro.login() 拿 wx.login 临时 code
 *   2. 带 x-wx-code 头调 /api/login
 *   3. 服务端走 WxAuth.code2Session 换 openid → 建档 → 签发 token
 *
 * 本地开发（API_BASE 是 localhost）时，wx.login 可能失败（开发者工具没登录）。
 * 此时调用方可以传 localOpenid 直接带 X-Local-Openid 头走旁路。
 */
export async function login(params?: { code?: string; localOpenid?: string }): Promise<LoginResult> {
  const headers: Record<string, string> = {};

  if (params?.code) {
    headers["x-wx-code"] = params.code;
  } else if (params?.localOpenid) {
    headers["X-Local-Openid"] = params.localOpenid;
  } else {
    // 自动调 wx.login（只在小程序环境有效，H5/Node 里会抛）
    try {
      const res = await Taro.login();
      if (res.code) headers["x-wx-code"] = res.code;
    } catch {
      throw new ApiError(1001, "wx.login 失败：当前环境不支持微信登录，请传入 localOpenid");
    }
    if (!headers["x-wx-code"]) {
      throw new ApiError(1002, "wx.login 未返回 code");
    }
  }

  return post<LoginResult>("/api/login", {}, headers);
}

/** 拉配置 */
export const configPull = (clientVersion = 1) =>
  post<{ version: number; configs: Record<string, unknown> }>("/api/configPull", { clientVersion });

/** 抽卡 */
export const draw = (times: 1 | 10) => post<unknown>("/api/draw", { times });

/** 关卡列表 + 进度 */
export const stageList = () => post<unknown>("/api/stageList");

/** 关卡结算（带战斗结果 + AntiCheat 校验） */
export const settle = (payload: unknown) => post<unknown>("/api/settle", payload);

/** 排行榜 */
export const rankList = (seasonId?: string) => post<unknown>("/api/rankList", { seasonId });
