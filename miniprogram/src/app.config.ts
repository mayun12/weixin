export default defineAppConfig({
  pages: [
    "pages/home/index",
    "pages/draw/index",
    "pages/stage/index",
    "pages/battle/index",
    "pages/rank/index"
  ],
  window: {
    backgroundTextStyle: "light",
    navigationBarBackgroundColor: "#1a1a2e",
    navigationBarTitleText: "字将守城",
    navigationBarTextStyle: "white"
  },
  tabBar: {
    color: "#888888",
    selectedColor: "#e94560",
    backgroundColor: "#16213e",
    borderStyle: "black",
    list: [
      { pagePath: "pages/home/index", text: "主城" },
      { pagePath: "pages/draw/index", text: "抽卡" },
      { pagePath: "pages/stage/index", text: "关卡" },
      { pagePath: "pages/rank/index", text: "排行" }
    ]
  }
});
