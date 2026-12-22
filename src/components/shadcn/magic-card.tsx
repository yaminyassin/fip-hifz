import type { CSSProperties, PointerEvent, ReactNode } from "react";

import { cn } from "@/lib/utils";

interface MagicCardProps {
  children: ReactNode;
  className?: string;
  gradientSize?: number;
  gradientColor?: string;
  gradientOpacity?: number;
}

// Written straight to the element: the glow follows the pointer without a
// React render per movement.
function moveGlow({ currentTarget, clientX, clientY }: PointerEvent<HTMLDivElement>) {
  const { left, top } = currentTarget.getBoundingClientRect();
  currentTarget.style.setProperty("--glow-x", `${clientX - left}px`);
  currentTarget.style.setProperty("--glow-y", `${clientY - top}px`);
}

export function MagicCard({
  children,
  className,
  gradientSize = 200,
  gradientColor = "#262626",
  gradientOpacity = 0.8,
}: MagicCardProps) {
  const glow: CSSProperties = {
    background: `radial-gradient(${gradientSize}px circle at var(--glow-x, 50%) var(--glow-y, 50%), ${gradientColor}, transparent 100%)`,
    opacity: gradientOpacity,
  };

  return (
    <div
      onPointerMove={moveGlow}
      className={cn(
        "group relative flex size-full overflow-hidden rounded-xl bg-neutral-100 dark:bg-neutral-900 border text-black dark:text-white",
        className
      )}
    >
      <div className="relative z-10">{children}</div>
      <div className="pointer-events-none absolute -inset-px rounded-xl opacity-0 transition-opacity duration-300 group-hover:opacity-100">
        <div className="size-full" style={glow} />
      </div>
    </div>
  );
}
