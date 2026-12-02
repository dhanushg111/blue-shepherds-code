"use client";

import { cn } from "@/lib/utils";
import { Terminal } from "lucide-react";

interface TerminalBlockProps {
  title?: string;
  lines: string[];
  className?: string;
  /** Apply the line-in stagger animation */
  animate?: boolean;
}

/**
 * A compact terminal panel used to show log lines, command output, etc.
 * Includes a faux window chrome (traffic-light dots) and scanline overlay.
 */
export function TerminalBlock({
  title = "terminal",
  lines,
  className,
  animate = true,
}: TerminalBlockProps) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-md border border-border/70 bg-[oklch(0.13_0.02_260)] scanlines",
        className
      )}
    >
      <div className="flex items-center gap-2 border-b border-border/40 bg-[oklch(0.16_0.02_260)] px-3 py-2">
        <span className="h-2.5 w-2.5 rounded-full bg-red-500/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-amber-500/70" />
        <span className="h-2.5 w-2.5 rounded-full bg-green-500/70" />
        <span className="ml-2 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
          <Terminal className="h-3 w-3" />
          {title}
        </span>
      </div>
      <pre className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-3 font-mono text-[12px] leading-relaxed text-foreground/90">
        {lines.map((l, i) => (
          <div
            key={i}
            className={cn("whitespace-pre-wrap", animate && "line-in")}
            style={{ animationDelay: animate ? `${i * 80}ms` : undefined }}
          >
            <span className="text-primary">›</span>{" "}
            <span className={lineClass(l)}>{l}</span>
          </div>
        ))}
      </pre>
    </div>
  );
}

function lineClass(line: string): string {
  const lower = line.toLowerCase();
  if (
    lower.includes("error") ||
    lower.includes("critical") ||
    lower.includes("malicious") ||
    lower.includes("captured") ||
    lower.includes("loot")
  ) {
    return "text-red-400";
  }
  if (lower.includes("warn") || lower.includes("softfail") || lower.includes("tor")) {
    return "text-amber-400";
  }
  if (lower.includes("success") || lower.includes("ok") || lower.includes("pass")) {
    return "text-green-400";
  }
  if (lower.startsWith("[") || lower.includes(":")) {
    return "text-cyan-300";
  }
  return "text-foreground/80";
}
