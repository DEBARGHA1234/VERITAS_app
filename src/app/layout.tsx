import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { headers } from "next/headers";
import { Toaster } from "sonner";
import pkg from "../../package.json";
import { Sidebar } from "@/components/Sidebar";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "VERITAS Console",
  description: "Operator console for model passports, differential impact scans, and Tier 0 simulated enclaves.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await headers();
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen antialiased">
        <div className="md:flex min-h-screen">
          <Sidebar version={pkg.version} />
          <main className="flex-1 p-4 md:p-6 max-w-6xl mx-auto w-full">{children}</main>
        </div>
        <Toaster position="bottom-right" />
      </body>
    </html>
  );
}
