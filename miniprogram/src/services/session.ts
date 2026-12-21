import Taro from "@tarojs/taro";

const TOKEN_KEY = "zijiang_token";
const OPENID_KEY = "zijiang_openid";
const ARCHIVE_KEY = "zijiang_archive";

/** 服务端返回的会话 token */
export function getToken(): string | null {
  try {
    return Taro.getStorageSync(TOKEN_KEY) || null;
  } catch {
    return null;
  }
}

export function setToken(token: string) {
  Taro.setStorageSync(TOKEN_KEY, token);
}

export function clearToken() {
  Taro.removeStorageSync(TOKEN_KEY);
  Taro.removeStorageSync(OPENID_KEY);
}

export function getOpenid(): string | null {
  try {
    return Taro.getStorageSync(OPENID_KEY) || null;
  } catch {
    return null;
  }
}

export function setOpenid(openid: string) {
  Taro.setStorageSync(OPENID_KEY, openid);
}

/** 客户端缓存的最新存档（减少每次打开首页都拉一次） */
export function getArchive<T = unknown>(): T | null {
  try {
    const raw = Taro.getStorageSync(ARCHIVE_KEY);
    return raw ? (JSON.parse(raw as string) as T) : null;
  } catch {
    return null;
  }
}

export function setArchive(archive: unknown) {
  Taro.setStorageSync(ARCHIVE_KEY, JSON.stringify(archive));
}

export function clearArchive() {
  Taro.removeStorageSync(ARCHIVE_KEY);
}

/** 全部清掉（退出登录时用） */
export function clearAll() {
  clearToken();
  clearArchive();
}
