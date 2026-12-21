import { PropsWithChildren } from "react";
import "./app.scss";

/**
 * 小程序 App 入口。
 * Taro 编译到 weapp 平台时会自动生成 app.json + app.js。
 * 这里只负责全局样式和生命周期钩子。
 */
export default function App({ children }: PropsWithChildren) {
  return children;
}
