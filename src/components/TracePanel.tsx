import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";

export function TracePanel({ trace, latency }: { trace: any[]; latency: number | null }) {
  return (
    <Card className="p-4 bg-card/50 backdrop-blur h-full">
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-semibold">Reasoning Trace</h3>
        {latency !== null && (
          <Badge variant={latency < 1500 ? "default" : "secondary"}>{latency} ms</Badge>
        )}
      </div>
      <ScrollArea className="h-[420px] pr-2">
        {!trace?.length && (
          <p className="text-xs text-muted-foreground">Tool calls and LLM steps will appear here.</p>
        )}
        <div className="space-y-2">
          {trace?.map((t, i) => (
            <div key={i} className="rounded-md border border-border bg-background/40 p-2 text-xs">
              {t.tool ? (
                <>
                  <div className="flex justify-between">
                    <span className="font-mono text-primary">→ {t.tool}</span>
                    <span className="text-muted-foreground">{t.tool_ms}ms</span>
                  </div>
                  <pre className="mt-1 whitespace-pre-wrap text-[10px] text-muted-foreground">
                    {JSON.stringify(t.args, null, 0)}
                  </pre>
                  <pre className="mt-1 whitespace-pre-wrap text-[10px] text-foreground/70 max-h-24 overflow-auto">
                    {JSON.stringify(t.result, null, 0)?.slice(0, 400)}
                  </pre>
                </>
              ) : (
                <>
                  <div className="flex justify-between">
                    <span className="font-mono text-accent">⚙ LLM step {t.step}</span>
                    <span className="text-muted-foreground">{t.llm_ms}ms</span>
                  </div>
                  {t.content && <p className="mt-1 text-foreground/80">{t.content}</p>}
                  {t.tool_calls?.length > 0 && (
                    <p className="text-[10px] text-muted-foreground mt-1">
                      requested: {t.tool_calls.map((tc: any) => tc.function.name).join(", ")}
                    </p>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      </ScrollArea>
    </Card>
  );
}