import { cn } from "@/lib/utils";

export function VoiceOrb({ state }: { state: "idle" | "listening" | "thinking" | "speaking" }) {
  return (
    <div className="relative h-48 w-48 flex items-center justify-center">
      <div
        className={cn(
          "absolute inset-0 rounded-full transition-all duration-500",
          state === "idle" && "bg-muted/30",
          state === "listening" && "bg-primary/30 animate-pulse",
          state === "thinking" && "bg-accent/30 animate-pulse",
          state === "speaking" && "bg-primary/40"
        )}
        style={{ filter: "blur(20px)" }}
      />
      <div
        className={cn(
          "relative h-32 w-32 rounded-full border border-border/50 backdrop-blur-md flex items-center justify-center transition-all",
          state === "listening" && "scale-110 border-primary",
          state === "thinking" && "border-accent",
          state === "speaking" && "scale-105 border-primary"
        )}
        style={{
          background: "var(--gradient-hero)",
          boxShadow: state !== "idle" ? "var(--glow-primary)" : undefined,
        }}
      >
        <div className="text-center">
          <div className="text-xs uppercase tracking-widest text-muted-foreground">{state}</div>
        </div>
      </div>
    </div>
  );
}