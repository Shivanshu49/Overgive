"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS = [
  { href: "/agent-test", label: "Agent test", matchPrefix: "/agent-test" },
  { href: "/leak-report", label: "Check past orders", matchPrefix: "/leak-report" },
] as const;

export function PrimaryNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2">
      {NAV_ITEMS.map((item) => {
        const isActive =
          pathname === item.href || pathname.startsWith(`${item.matchPrefix}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className="cf-nav-link text-sm font-medium"
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
