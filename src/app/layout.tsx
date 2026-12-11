import type { Metadata } from "next";
import { Outfit, Syne } from "next/font/google";
import { headers } from "next/headers";
import { Providers } from "@/components/providers";
import "./globals.css";

const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", display: "swap" });
const syne = Syne({ subsets: ["latin"], variable: "--font-syne", display: "swap" });
export const metadata: Metadata = {
  title: "Lattix — post-quantum trading journal",
  description: "A trading journal that encrypts every trade in the browser with ML-KEM-768, X25519, and AES-256-GCM.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await headers();
  return (
    <html lang="en" className={`${outfit.variable} ${syne.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
