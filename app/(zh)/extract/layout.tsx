import { Footer } from "@/components/footer";
import { Header } from "@/components/header";

export default function ExtractLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex flex-grow flex-col">{children}</main>
      <Footer />
    </div>
  );
}
