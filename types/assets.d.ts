// 资源模块的类型声明。
//
// 为什么需要这个文件：仓库把 Next 自动生成的 next-env.d.ts 忽略了（.gitignore 第 49 行），
// 而 *.svg / *.png 的类型恰好来自它引用的 Next 全局类型。结果是本地有这个文件、tsc 通过；
// CI 上是全新克隆、没有它，tsc 就报 "Cannot find module '@/assets/xxx.svg'"。
// 这里显式声明，不再依赖生成物。
//
// 声明形状与 Next 的 image-types/global.d.ts 保持一致：
// svg 用 any（SVGR 会把它变成组件，写死成 FC 反而会卡住 alt 之类的合法用法），
// 位图用 next/image 的 StaticImageData。

declare module "*.svg" {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const content: any;
  export default content;
}

declare module "*.png" {
  const content: import("next/image").StaticImageData;
  export default content;
}

declare module "*.jpg" {
  const content: import("next/image").StaticImageData;
  export default content;
}

declare module "*.jpeg" {
  const content: import("next/image").StaticImageData;
  export default content;
}

declare module "*.webp" {
  const content: import("next/image").StaticImageData;
  export default content;
}

declare module "*.gif" {
  const content: import("next/image").StaticImageData;
  export default content;
}
