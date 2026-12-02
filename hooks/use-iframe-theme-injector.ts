import { useEditorStore } from "@/store/editor-store";
import { EmbedMessage, IframeStatus, MESSAGE } from "@/types/live-preview-embed";
import { useBrandStore } from "@/store/brand-store";
import { applyThemeToElement, formatThemeColorForElement } from "@/utils/apply-theme";
import { composeBrandStyles } from "@/utils/brand-compose";
import { probeInjectedTheme, PROBE_KEYS, type ProbeResult } from "@/utils/injected-theme-probe";
import { useCallback, useEffect, useRef, useState } from "react";

const THEME_UPDATE_DEBOUNCE_MS = 50;

export interface UseIframeThemeInjectorProps {
  allowCrossOrigin?: boolean; // default false - must explicitly opt-in for external sites
  iframeRef?: React.RefObject<HTMLIFrameElement | null>; // optional - hook provides one if not given
}

/**
 * Unified hook for iframe theme injection
 * Same-origin: Direct theme application (no validation needed)
 * Cross-origin: postMessage communication with validation
 */
export const useIframeThemeInjector = ({
  allowCrossOrigin = false,
  iframeRef,
}: UseIframeThemeInjectorProps = {}) => {
  const internalRef = useRef<HTMLIFrameElement | null>(null);
  const ref = iframeRef ?? internalRef;

  const themeState = useEditorStore((state) => state.themeState);
  const activeBrand = useBrandStore((state) => state.activeBrand);
  const [status, setStatus] = useState<IframeStatus>("unknown");
  const [themeInjectionError, setThemeInjectionError] = useState<string | null>(null);
  // 注入后的回读结果：写入成功 ≠ 生效（宿主样式表可能覆盖）
  const [themeProbe, setThemeProbe] = useState<ProbeResult | null>(null);
  const validationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const themeUpdateTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applySameOriginTheme = useCallback(() => {
    if (allowCrossOrigin) return; // Only for same-origin mode

    const iframe = ref.current;
    const iframeRoot = iframe?.contentDocument?.documentElement;
    if (!iframeRoot) return;

    // 品牌编辑时 iframe 预览也要跟着切，否则同一份主题在两种预览里不一样
    const composed = { ...themeState, styles: composeBrandStyles(themeState.styles, activeBrand) };
    applyThemeToElement(composed, iframeRoot);

    // 回读校验：只读一次计算值，与期望值比对；不阻断渲染，写入空洞时表现为 ok=false
    const view = iframe?.contentWindow;
    if (view) {
      const cs = view.getComputedStyle(iframeRoot);
      // 两处都必须对齐 applyThemeToElement：① 按当前明暗模式取那套 styles；
      // ② 颜色要过同一个 HSL 变换，否则拿 #ffffff 比 hsl(0 0% 100%) 必然误报。
      const modeStyles = (composed.styles?.[composed.currentMode] ?? {}) as Record<string, unknown>;
      const expected: Record<string, unknown> = {};
      for (const key of PROBE_KEYS) {
        const raw = modeStyles[key];
        if (typeof raw === "string") expected[key] = formatThemeColorForElement(raw);
      }
      const next = probeInjectedTheme((key) => cs.getPropertyValue("--" + key), expected);
      setThemeProbe((prev) =>
        prev && prev.ok === next.ok && prev.mismatches.join("|") === next.mismatches.join("|")
          ? prev
          : next
      );
    }
  }, [allowCrossOrigin, ref, themeState, activeBrand]);

  /**
   * iframe 当前所在的 origin。
   *
   * R-10：postMessage 的目标源原来写死 "*"——iframe 一旦导航到另一域，
   * 主题数据仍然会被投递过去。现在能精确就精确。
   *
   * 跨域时读不到 contentWindow.location（会抛），退回到 src 的 origin；
   * 两者都拿不到就不发——宁可不发，也不把主题数据丢给未知的目标。
   */
  const targetOrigin = useCallback((): string | null => {
    const iframe = ref.current;
    if (!iframe) return null;

    try {
      const location = iframe.contentWindow?.location;
      if (location?.origin && location.origin !== "null") return location.origin;
    } catch {
      // 跨域：读不到 location 是预期行为，走下面的 src 兜底
    }

    try {
      const src = iframe.getAttribute("src");
      if (!src) return null;
      const url = new URL(src, window.location.href);
      return url.origin === "null" ? null : url.origin;
    } catch {
      return null;
    }
  }, [ref]);

  const postMessage = useCallback(
    (msg: EmbedMessage) => {
      const iframe = ref.current;
      if (!iframe?.contentWindow) return;

      const origin = targetOrigin();
      if (!origin) {
        // 目标源不可知：不投递。"*" 会把主题数据送到任何被导航到的域。
        return;
      }

      try {
        iframe.contentWindow.postMessage(msg, origin);
      } catch (error) {
        console.warn("Failed to send message to iframe:", error);
        setThemeInjectionError("Failed to establish the connection.");
      }
    },
    [ref, targetOrigin]
  );

  const startCrossOriginValidation = useCallback(() => {
    setStatus("checking");
    postMessage({ type: MESSAGE.PING });

    clearTimeout(validationTimeoutRef.current!);
    validationTimeoutRef.current = setTimeout(() => {
      setStatus("missing");
      setThemeInjectionError(
        "The Ztheme's live theme preview script could not be found. Please make sure the script is included in the website's source code and try again."
      );
    }, 3000);
  }, [postMessage]);

  // Listen for iframe load
  useEffect(() => {
    const iframe = ref.current;
    if (!iframe) {
      setStatus("unknown");
      return;
    }

    const handleLoad = () => {
      if (allowCrossOrigin) {
        // Cross-origin: validate via postMessage
        startCrossOriginValidation();
      } else {
        // Same-origin: just apply theme directly
        applySameOriginTheme();
        setStatus("supported"); // Always supported for same-origin
        setThemeInjectionError(null);
      }
    };

    // Check immediately if already loaded
    if (iframe.src) handleLoad();

    iframe.addEventListener("load", handleLoad);
    return () => iframe.removeEventListener("load", handleLoad);
    // ref 是 iframeRef ?? internalRef，两者身份稳定；列进来是因为下面读了 ref.current，
    // 父组件若换了 ref 对象，这个 effect 必须重跑并重新挂 load 监听。
  }, [allowCrossOrigin, startCrossOriginValidation, applySameOriginTheme, ref]);

  // Listen for cross-origin messages (only when needed)
  useEffect(() => {
    if (!allowCrossOrigin) return;

    const handleMessage = (event: MessageEvent<EmbedMessage>) => {
      const iframe = ref.current;
      if (!iframe || event.source !== iframe.contentWindow) return;

      // R-10：只认 iframe 自己那个域发来的消息。source 校验挡的是
      // 「别的窗口假冒」，origin 校验挡的是「iframe 导航到了别处、
      // 那边的页面发消息来干扰预览状态」。两道都要。
      const expectedOrigin = targetOrigin();
      if (expectedOrigin && event.origin !== expectedOrigin) return;

      const message = event.data;
      clearTimeout(validationTimeoutRef.current!);

      switch (message.type) {
        case MESSAGE.EMBED_LOADED:
          console.log("Ztheme Embed: Embed loaded");
          setThemeInjectionError(null);
          break;

        case MESSAGE.PONG:
          setStatus("connected");
          setThemeInjectionError(null);
          postMessage({ type: MESSAGE.CHECK_SHADCN });
          break;

        case MESSAGE.SHADCN_STATUS:
          const { supported } = message.payload;
          if (supported) {
            setStatus("supported");
            setThemeInjectionError(null);
          } else {
            setStatus("unsupported");
            setThemeInjectionError(
              "实时主题预览需要 shadcn/ui 环境，请确认基础的 shadcn/ui 变量已正确配置。"
            );
          }
          break;

        case MESSAGE.EMBED_ERROR:
          const { error } = message.payload;
          console.error("Ztheme Embed: Error from iframe:", error);
          setStatus("error");
          setThemeInjectionError(error);
          break;
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [allowCrossOrigin, ref, postMessage, targetOrigin]);

  // Handle theme updates
  useEffect(() => {
    if (allowCrossOrigin) {
      // Cross-origin: debounced postMessage (only if supported)
      if (status === "supported") {
        clearTimeout(themeUpdateTimeoutRef.current!);
        themeUpdateTimeoutRef.current = setTimeout(() => {
          postMessage({
            type: MESSAGE.THEME_UPDATE,
            payload: {
              themeState: {
                ...themeState,
                styles: composeBrandStyles(themeState.styles, activeBrand),
              },
            },
          });
        }, THEME_UPDATE_DEBOUNCE_MS);
      } else if (status === "missing") {
        // R-10：脚本迟到加载时补推一次全量。原先只在 supported 时才推，
        // 于是「脚本 3 秒后才就绪」会让编辑器与预览静默分叉——
        // 用户看到的预览是旧主题，界面却没有任何提示说它没同步。
        clearTimeout(themeUpdateTimeoutRef.current!);
        themeUpdateTimeoutRef.current = setTimeout(() => {
          postMessage({
            type: MESSAGE.THEME_UPDATE,
            payload: {
              themeState: {
                ...themeState,
                styles: composeBrandStyles(themeState.styles, activeBrand),
              },
            },
          });
        }, THEME_UPDATE_DEBOUNCE_MS);
      }
    } else {
      // Same-origin: immediate direct application
      applySameOriginTheme();
    }
  }, [themeState, activeBrand, allowCrossOrigin, status, applySameOriginTheme, postMessage]);

  // Cleanup
  useEffect(() => {
    return () => {
      clearTimeout(validationTimeoutRef.current!);
      clearTimeout(themeUpdateTimeoutRef.current!);
    };
  }, []);

  return {
    ref,
    status: allowCrossOrigin ? status : "supported", // Same-origin is always "supported"
    retryValidation: allowCrossOrigin ? startCrossOriginValidation : applySameOriginTheme,
    themeInjectionError,
    themeProbe,
  };
};
