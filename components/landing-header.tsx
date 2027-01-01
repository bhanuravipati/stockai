import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Brand } from "@/components/brand";

/** What a visitor sees. The tools, the search and the rest of the menu come with an account. */
export function LandingHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur supports-backdrop-filter:bg-background/60 print:hidden">
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-7xl items-center gap-1 px-4 sm:gap-2 md:px-6">
        <Brand />
        <Link href="/our-research" className={buttonVariants({ variant: "ghost", className: "ml-auto h-10 px-3" })}>Research</Link>
        <Link href="/sign-in" className={buttonVariants({ variant: "ghost", className: "h-10 px-3" })}>Sign in</Link>
        <Link href="/sign-up" className={buttonVariants({ className: "h-10 px-4" })}>Sign up</Link>
      </nav>
    </header>
  );
}
