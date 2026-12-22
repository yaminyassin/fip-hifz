import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

interface BlurInProps {
  word: string;
  className?: string;
  variant?: {
    hidden: { filter: string; opacity: number };
    visible: { filter: string; opacity: number };
  };
  duration?: number;
}

const BlurIn = ({ word, className, variant, duration = 1 }: BlurInProps) => {
  const blurMatch = variant?.hidden.filter.match(/blur\(([^)]+)\)/);
  const style = {
    "--blur-in-duration": `${duration}s`,
    ...(blurMatch ? { "--blur-in-from": blurMatch[1] } : {}),
  } as CSSProperties;

  return (
    <h1
      style={style}
      className={cn(
        "animate-blur-in font-display text-center text-4xl font-bold tracking-[-0.02em] drop-shadow-xs md:text-7xl md:leading-20",
        className
      )}
    >
      {word}
    </h1>
  );
};

export default BlurIn;
