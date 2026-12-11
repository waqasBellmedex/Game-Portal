"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Gamepad2, Sparkles } from "lucide-react";
import { portalConfig } from "@/config/portal.config";

export function PortalHeader() {
  const pathname = usePathname();

  return (
    <header
      className="sticky top-0 z-30 border-b-2 backdrop-blur-md"
      style={{
        backgroundColor:
          "color-mix(in srgb, var(--surface-bg) 90%, transparent)",
        borderColor: "var(--brand-gold)",
      }}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{ outlineColor: "var(--brand-gold)" }}
        >
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
            style={{
              background:
                "linear-gradient(135deg, var(--brand-accent) 0%, var(--brand-gold) 100%)",
            }}
            aria-hidden="true"
          >
            <Gamepad2 className="h-5 w-5" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-base font-bold tracking-tight">
              {portalConfig.brand.name}
            </span>
            {portalConfig.brand.partnerBadge && (
              <span
                className="text-[11px] font-medium"
                style={{ color: "var(--brand-gold)" }}
              >
                {portalConfig.brand.partnerBadge}
              </span>
            )}
          </span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-2">
          <ul className="flex items-center gap-1 text-sm font-medium">
            {portalConfig.navigation.map((item) => {
              const isCurrent =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={isCurrent ? "page" : undefined}
                    className="rounded-lg px-3 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                    style={{
                      backgroundColor: isCurrent
                        ? "var(--surface-elevated)"
                        : "transparent",
                      color: isCurrent
                        ? "var(--text-primary)"
                        : "var(--text-muted)",
                      outlineColor: "var(--brand-gold)",
                    }}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>

          {portalConfig.features.showDemoModeBanner && (
            <span
              className="hidden sm:inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold"
              style={{
                backgroundColor: "var(--surface-elevated)",
                color: "var(--brand-gold)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Open Demo
            </span>
          )}
        </nav>
      </div>
    </header>
  );
}
