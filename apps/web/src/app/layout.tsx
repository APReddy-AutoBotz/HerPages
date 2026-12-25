import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { brand, semantic } from "@herpages/design-tokens";
import { tokenCss } from "@/ui/palette";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: brand.name, template: `%s | ${brand.name}` },
  description: "A private place for a girl's or a woman's own story, goals and next steps, kept on her phone.",
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: semantic.light.background },
    { media: "(prefers-color-scheme: dark)", color: semantic.dark.background },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en-IN">
      <head><style nonce={nonce} dangerouslySetInnerHTML={{ __html: tokenCss }} /></head>
      <body>
        <a className="skip" href="#main">Skip to the content</a>
        <header className="site">
          <Link className="brand" href="/">{brand.name}</Link>
          <nav aria-label="Main">
            <Link href="/opportunities">Opportunities</Link>
            <Link href="/help">Help numbers</Link>
            <Link href="/privacy">Privacy</Link>
          </nav>
        </header>
        <main id="main" tabIndex={-1}>{children}</main>
        <footer className="site">
          <p>{brand.name}. {brand.tagline}</p>
          <nav aria-label="More">
            <Link href="/privacy">How information is handled</Link>
            <Link href="/work">For organizations and editors</Link>
          </nav>
        </footer>
      </body>
    </html>
  );
}
