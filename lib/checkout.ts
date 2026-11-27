import { useEditorStore } from "@/store/editor-store";
import { PolarEmbedCheckout } from "@polar-sh/checkout/embed";
import * as Sentry from "@sentry/nextjs";

export const openCheckout = async (link: string) => {
  const mode = useEditorStore.getState().themeState.currentMode;

  try {
    // This creates the checkout iframe and returns a Promise
    // that resolves when the checkout is fully loaded
    const checkout = await PolarEmbedCheckout.create(link, mode);

    // Now you can interact with the checkout instance
    return checkout;
  } catch (error) {
    console.error("打开结账失败", error);
    Sentry.captureException(error, { extra: { stage: "open-checkout" } });
  }
};
