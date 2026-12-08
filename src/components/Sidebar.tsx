"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, FolderGit2, LogOut, Plug } from "lucide-react";

const NAV = [
  { href: "/", label: "Projects", Icon: FolderGit2, match: (p: string) => p === "/" || p.startsWith("/projects") },
  { href: "/benchmarks", label: "Benchmarks", Icon: BarChart3, match: (p: string) => p.startsWith("/benchmarks") },
  { href: "/connections", label: "Connections", Icon: Plug, match: (p: string) => p.startsWith("/connections") },
];

function BrandHeader({ onSignOut }: { onSignOut: () => void }) {
  return (
    <div className="flex items-center justify-between px-2 py-2 mb-3">
      <Link href="/" className="flex items-center gap-2.5">
        <svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect width="32" height="32" rx="8" className="fill-lav/10" />
          <path d="M9 16.5L13.8 21L23 11.5" className="stroke-pink" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="text-lg font-bold tracking-wide text-white">VERITAS</span>
      </Link>
      <button type="button" onClick={onSignOut} aria-label="Sign out" className="md:hidden inline-flex items-center gap-1 text-xs text-lav hover:text-pink cursor-pointer">
        <LogOut className="h-3.5 w-3.5" aria-hidden="true" /><span>Sign out</span>
      </button>
    </div>
  );
}

export function Sidebar({ version }: { version: string }) {
  const pathname = usePathname();
  const router = useRouter();
  if (pathname === "/login") return null;

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <aside className="bg-plum text-lav w-full md:w-[240px] md:min-h-screen shrink-0 flex flex-col justify-between p-4 no-print">
      <div>
        <BrandHeader onSignOut={signOut} />
        <nav aria-label="Primary" className="flex md:flex-col gap-1 overflow-x-auto">
          {NAV.map(({ href, label, Icon, match }) => (
            <Link key={href} href={href} className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium border-l-4 transition-colors ${match(pathname) ? "border-pink bg-lav/10 text-pink" : "border-transparent text-lav hover:bg-lav/5"}`}>
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /><span>{label}</span>
            </Link>
          ))}
        </nav>
      </div>
      <div className="hidden md:flex flex-col gap-3 pt-4 border-t border-lav/15 text-xs text-lav/80">
        <p className="leading-relaxed">Runtime evidence comes from a software TEE simulator (Tier 0), not hardware attestation.</p>
        <div className="flex items-center justify-between">
          <span>v{version}</span>
          <button type="button" onClick={signOut} className="inline-flex items-center gap-1 text-lav hover:text-pink cursor-pointer">
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" /><span>Sign out</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
