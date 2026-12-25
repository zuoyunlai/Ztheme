import { dirname } from "path";
import { fileURLToPath } from "url";
import nextPlugin from "@next/eslint-plugin-next";
import eslintReact from "@eslint-react/eslint-plugin";
import hooksPlugin from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const eslintConfig = [
  {
    plugins: {
      "@next/next": nextPlugin,
    },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
      "@next/next/no-page-custom-font": "off",
      "@next/next/no-img-element": "off",
    },
  },
  {
    /**
     * ESLint 10 生态里 eslint-plugin-react 7.x 的 peer 只到 ^9，无法安装。
     * 这里换成 @eslint-react（peer eslint: *），只启用与旧 react/recommended
     * 等价、且当前代码仍有意义的规则；React 19 已废弃的 string refs / findDOMNode
     * 之外的若干旧规则（jsx-uses-vars、prop-types 等）由 TS + 新 JSX 运行时接管。
     * 无等价物的 jsx-no-duplicate-props / no-unescaped-entities 由 TS 与人工评审覆盖
     * （升级前这两条在仓库中本就是零违规）。
     */
    plugins: {
      "@eslint-react": eslintReact,
    },
    rules: {
      "@eslint-react/no-missing-key": "error",
      "@eslint-react/no-duplicate-key": "error",
      "@eslint-react/no-missing-component-display-name": "error",
      "@eslint-react/no-direct-mutation-state": "error",
      "@eslint-react/jsx-no-children-prop": "error",
      "@eslint-react/jsx-no-comment-textnodes": "error",
      "@eslint-react/dom-no-dangerously-set-innerhtml-with-children": "error",
      "@eslint-react/dom-no-find-dom-node": "error",
      "@eslint-react/dom-no-render-return-value": "error",
      // 与旧配置保持一致：属性名交给 TS/浏览器校验
      "@eslint-react/dom-no-unknown-property": "off",
      // 旧配置关闭 unsafe target blank，保持关闭
      "@eslint-react/dom-no-unsafe-target-blank": "off",
    },
  },
  {
    plugins: {
      "react-hooks": hooksPlugin,
    },
    rules: {
      // Only use classic react-hooks rules (not React Compiler rules)
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  ...tseslint.configs.recommended,
  {
    // P2-11：浮空 Promise 靠人审会漏，用 type-aware 规则兜住。
    // 只开这一条，不引入 recommended-type-checked 的整包噪声。
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: __dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": [
        "error",
        {
          // node:test 的用例注册本来就不 await；把它们当已知安全的浮空调用。
          allowForKnownSafeCalls: [
            { name: "test", from: "package", package: "node:test" },
            { name: "it", from: "package", package: "node:test" },
            { name: "describe", from: "package", package: "node:test" },
            { name: "before", from: "package", package: "node:test" },
            { name: "after", from: "package", package: "node:test" },
            { name: "beforeEach", from: "package", package: "node:test" },
            { name: "afterEach", from: "package", package: "node:test" },
          ],
        },
      ],
    },
  },
  {
    rules: {
      "@typescript-eslint/no-empty-object-type": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          args: "all",
          argsIgnorePattern: "^_",
          caughtErrors: "all",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  {
    // 分层门禁（P1-8）：app/ 只做协议与展示，数据访问下沉到 lib/*-service。
    // 绕过 service 的裸 SQL 会让分页/可见性/配额出现第二套口径。
    files: ["app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/db",
              message: "app/ 不直连数据库：把查询放进 lib/*-service 再调用（见 check-error-contract 同期约定）。",
            },
          ],
          patterns: [
            {
              group: ["@/db/*"],
              message: "app/ 不直连 schema：数据访问下沉到 lib/*-service。",
            },
          ],
        },
      ],
    },
  },
  {
    /**
     * 分层门禁（P2-1）：lib/ 是服务层，不得反向依赖 actions/ 的 Server Action。
     *
     * 依赖方向只能是 actions/ → lib/*-service。反向 import 会把「路由层取数」
     * 绑到 action 上（lib/route-theme、lib/theme-detail 曾因此从 @/actions/themes
     * 读主题），既形成环，也让同一份读取出现两套口径。
     */
    files: ["lib/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/actions/*"],
              message:
                "lib/ 不反向依赖 actions/：读路径下沉到 lib/*-service（见 lib/theme-visibility.ts）。",
            },
          ],
        },
      ],
    },
  },
  {
    ignores: [
      ".next/**",
      ".next-*/**",
      "node_modules/**",
      // 临时脚本目录（.gitignore 已忽略），不应参与源码 lint
      ".tmp/**",
      // 本地部署包与临时 worktree（可重新生成，不属于源码）
      "release/**",
      ".worktrees/**",
      // 站点静态产物与 Next 生成文件不属于手写源码
      "public/**",
      "next-env.d.ts",
    ],
  },
];

export default eslintConfig;
