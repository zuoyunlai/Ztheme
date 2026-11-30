export const FIGMA_CONSTANTS = {
  shadcncraftUrl: "https://shadcraft.com?atp=Ztheme",
  previewUrl:
    "https://www.figma.com/design/AowV2WsmEZ4NXBlHlrsBg8/shadcncraft-Pro-%E2%80%A2-v3.0.2-Beta-%E2%80%A2-Preview?node-id=7053-59081",
  /**
   * 页面可见价与 JSON-LD 的 offers.price 共用这一个值。
   * 分开写会漂：曾经页面写 ¥119、结构化数据写 89，属于「标记与页面不一致」。
   */
  priceCny: 119,
  designers: [
    { name: "设计师 1", avatar: "/figma-onboarding/avatar-1.png", fallback: "D1" },
    { name: "设计师 2", avatar: "/figma-onboarding/avatar-2.png", fallback: "D2" },
    { name: "设计师 3", avatar: "/figma-onboarding/avatar-3.png", fallback: "D3" },
    { name: "设计师 4", avatar: "/figma-onboarding/avatar-4.png", fallback: "D4" },
    { name: "设计师 5", avatar: "/figma-onboarding/avatar-5.png", fallback: "D5" },
  ],
  steps: [
    {
      step: "第 1 步",
      title: "下载套件",
      description: "获取完整的 shadcncraft Figma UI 套件",
    },
    {
      step: "第 2 步",
      title: "打开插件",
      description: "启动 shadcncraft Figma 插件",
    },
    {
      step: "第 3 步",
      title: "应用你的主题",
      description: "用自定义主题改造组件",
    },
  ],
  features: [
    "shadcn/ui Figma Kit 全部官方区块与组件",
    "121 Pro Blocks",
    "242 Pro Components",
    "14 Pro Pages, 1 Site",
    "Figma 插件",
    "快速支持",
  ],
};

export const redirectToShadcncraft = () => {
  window.open(FIGMA_CONSTANTS.shadcncraftUrl, "_blank");
};
