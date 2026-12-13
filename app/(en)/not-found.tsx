import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function EnNotFound() {
  return (
    <main className="bg-background flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <p className="text-muted-foreground text-7xl font-extrabold">404</p>
      <h1 className="mt-4 text-2xl font-semibold">This page does not exist.</h1>
      <p className="text-muted-foreground mt-2 max-w-md text-sm">
        The link may be outdated, or the theme may no longer be published.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button asChild>
          <Link href="/en">Back to home</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/en/themes">Browse themes</Link>
        </Button>
      </div>
    </main>
  );
}
