import { ChatProvider } from "@/hooks/use-chat-context";

export default function EditorLayout({ children }: { children: React.ReactNode }) {
  return <ChatProvider autoStartPendingPrompt>{children}</ChatProvider>;
}
