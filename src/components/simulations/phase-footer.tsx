"use client";

import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface PhaseFooterProps {
  onNext?: () => void;
  onPrev?: () => void;
  nextLabel?: string;
  prevLabel?: string;
  nextDisabled?: boolean;
  /** Optional hint shown above the next button */
  hint?: string;
}

export function PhaseFooter({
  onNext,
  onPrev,
  nextLabel = "Next phase",
  prevLabel = "Previous",
  nextDisabled = false,
  hint,
}: PhaseFooterProps) {
  return (
    <div className="mt-8 flex flex-col gap-2 border-t border-border/40 pt-4 sm:flex-row sm:items-center sm:justify-between">
      {onPrev && (
        <Button
          variant="ghost"
          onClick={onPrev}
          className="font-mono text-xs"
        >
          <ChevronLeft className="mr-1 h-4 w-4" />
          {prevLabel}
        </Button>
      )}
      {!onPrev && <div />}

      <div className="flex items-center gap-3">
        {hint && (
          <span className="font-mono text-xs text-muted-foreground">
            {hint}
          </span>
        )}
        {onNext && (
          <Button
            onClick={onNext}
            disabled={nextDisabled}
            className="font-mono text-xs"
          >
            {nextLabel}
            <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
