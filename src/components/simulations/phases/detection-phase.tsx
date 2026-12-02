"use client";

import type { ElementType, ReactNode } from "react";
import type { AttackSimulation } from "@/types/attack";
import { PhaseFooter } from "../phase-footer";
import { TerminalBlock } from "@/components/shared/terminal-block";
import { buildDetectionBriefing } from "@/lib/detection-briefing";
import type { BriefingCard, BriefingIcon } from "@/lib/detection-briefing";
import { Bell, ShieldAlert, Clock, User, Globe, Zap, DollarSign, Link } from "lucide-react";

/**
 * Detection Phase — the SOC alert that fired for the attack the analyst just
 * watched.
 *
 * Nothing is hardcoded here: every title, row, event, indicator and SIEM line
 * comes from `buildDetectionBriefing(attack)`, which reads the attack's own
 * alerts, IOCs, live events and cinematic scene. `scripts/patch-spa-detection.ts`
 * inlines this component together with that module into the private SPA bundle,
 * so keep every import on a single line.
 */
export function DetectionPhase({
  attack,
  onNext,
  onPrev,
}: {
  attack: AttackSimulation;
  onNext: () => void;
  onPrev: () => void;
}) {
  const briefing = buildDetectionBriefing(attack);
  const gridCards = briefing.cards.filter((card) => card.kind !== "indicators");
  const indicatorCard = briefing.cards.find((card) => card.kind === "indicators");

  return (
    <div className="fade-up space-y-5">
      <div className="rounded-lg border border-red-500/40 bg-red-500/5 p-5 pulse-alert">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg bg-red-500/15 ring-1 ring-red-500/40">
            <Bell className="h-6 w-6 text-red-400" />
          </div>
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider ${severityChip(attack.severity)}`}
              >
                {attack.severity} severity
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                {briefing.incidentId}
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                · Opened {briefing.openedAt}
              </span>
            </div>
            <h2 className="mt-2 font-mono text-xl font-bold text-foreground">
              {briefing.alertTitle}
            </h2>
            <p className="mt-1 text-sm text-foreground/85">{briefing.alertDescription}</p>
          </div>
        </div>
      </div>

      {/* Alert detail grid: affected asset, attack source, timeline, runbook checks */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {gridCards.map((card) => (
          <BriefingCardView key={card.id} card={card} />
        ))}
        {briefing.correlated.length > 0 && (
          <CardShell icon="bell" title="Correlated alerts">
            <ul className="space-y-2">
              {briefing.correlated.map((alert, index) => (
                <li key={`${alert.title}-${index}`} className="flex items-start gap-3 text-xs">
                  <span
                    className={`w-20 flex-shrink-0 rounded px-1.5 py-0.5 text-center font-mono text-[10px] uppercase tracking-wider ${severityChip(alert.severity)}`}
                  >
                    {alert.severity}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-foreground">{alert.title}</span>
                    <span className="mt-0.5 block text-muted-foreground">{alert.description}</span>
                  </span>
                </li>
              ))}
            </ul>
          </CardShell>
        )}
      </div>

      {/* Linked indicators span the full width so long values and notes stay readable */}
      {indicatorCard && indicatorCard.kind === "indicators" && (
        <CardShell icon={indicatorCard.icon} title={indicatorCard.title}>
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {indicatorCard.indicators.map((ioc, index) => (
              <li key={`${ioc.type}-${index}`} className="flex items-start gap-3 text-xs">
                <span className="w-20 flex-shrink-0">
                  <span className="rounded bg-red-500/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-red-400">
                    {ioc.type}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="break-all font-mono text-foreground">{ioc.value}</span>
                  {ioc.note ? (
                    <span className="mt-0.5 block text-muted-foreground">{ioc.note}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </CardShell>
      )}

      {/* SIEM log snapshot */}
      <div>
        <h3 className="mb-2 font-mono text-xs uppercase tracking-wider text-primary">
          SIEM alert snapshot
        </h3>
        <TerminalBlock title={`siem · alert ${briefing.incidentId}`} lines={briefing.siemLines} />
      </div>

      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-400" />
          <div>
            <h4 className="font-mono text-sm font-semibold text-foreground">
              Your move, analyst
            </h4>
            <p className="mt-1 text-sm text-muted-foreground">{briefing.analystBriefing}</p>
          </div>
        </div>
      </div>

      <PhaseFooter
        onNext={onNext}
        onPrev={onPrev}
        nextLabel="Acknowledge & investigate →"
        hint="SLA clock is ticking. Move to investigation."
      />
    </div>
  );
}

const ICONS: Record<BriefingIcon, ElementType> = {
  user: User,
  globe: Globe,
  clock: Clock,
  zap: Zap,
  dollar: DollarSign,
  link: Link,
  bell: Bell,
};

const SEVERITY_CHIP: Record<string, string> = {
  Critical: "bg-red-500/20 text-red-400",
  High: "bg-orange-500/20 text-orange-400",
  Medium: "bg-amber-500/20 text-amber-400",
  Low: "bg-muted/50 text-muted-foreground",
};

function severityChip(severity: string): string {
  return SEVERITY_CHIP[severity] ?? SEVERITY_CHIP.Low;
}

/** Colour of the timeline dot by who acted: attacker, victim, the system, or the SOC. */
const CHANNEL_DOT: Record<string, string> = {
  attacker: "bg-red-400",
  victim: "bg-amber-400",
  system: "bg-sky-500",
  soc: "bg-primary",
};

function channelDot(channel: string): string {
  return CHANNEL_DOT[channel] ?? CHANNEL_DOT.soc;
}

function BriefingCardView({ card }: { card: BriefingCard }) {
  if (card.kind === "rows") {
    return (
      <CardShell icon={card.icon} title={card.title}>
        <dl className="space-y-1.5">
          {card.rows.map(([label, value]) => (
            <div key={label} className="flex items-start justify-between gap-3 text-xs">
              <dt className="font-mono text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words text-right font-mono text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      </CardShell>
    );
  }

  if (card.kind === "timeline") {
    return (
      <CardShell icon={card.icon} title={card.title}>
        <ol className="space-y-2">
          {card.events.map((event, index) => (
            <li key={`${event.time}-${index}`} className="flex items-start gap-3 text-xs">
              <span className="w-28 flex-shrink-0 font-mono text-muted-foreground">{event.time}</span>
              <span
                className={`mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full ${channelDot(event.channel)}`}
              />
              <span className="min-w-0 flex-1 font-mono text-foreground">{event.title}</span>
            </li>
          ))}
        </ol>
      </CardShell>
    );
  }

  return (
    <CardShell icon={card.icon} title={card.title}>
      <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {card.indicators.map((ioc, index) => (
          <li key={`${ioc.type}-${index}`} className="flex items-start gap-3 text-xs">
            <span className="w-20 flex-shrink-0">
              <span className="rounded bg-red-500/10 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-red-400">
                {ioc.type}
              </span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="break-all font-mono text-foreground">{ioc.value}</span>
              {ioc.note ? (
                <span className="mt-0.5 block text-muted-foreground">{ioc.note}</span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </CardShell>
  );
}

function CardShell({
  icon,
  title,
  children,
}: {
  icon: BriefingIcon;
  title: string;
  children: ReactNode;
}) {
  const Icon = ICONS[icon] ?? Bell;
  return (
    <div className="rounded-lg border border-border/60 bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <Icon className="h-4 w-4 text-primary" />
        <h4 className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{title}</h4>
      </div>
      {children}
    </div>
  );
}
