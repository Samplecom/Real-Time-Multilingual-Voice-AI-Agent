import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type Campaign = { id: string; name: string; kind: string; script: string };

export function CampaignPanel({ onLaunch }: { onLaunch: (script: string, campaignName: string) => void }) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  useEffect(() => {
    supabase.from("campaigns").select("*").then(({ data }) => setCampaigns(data ?? []));
  }, []);
  return (
    <Card className="p-4 space-y-3 bg-card/50 backdrop-blur">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Outbound Campaigns</h3>
        <Badge variant="secondary">{campaigns.length}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        Simulate the agent calling out — it opens the call with the campaign script and lets the patient respond naturally.
      </p>
      {campaigns.map((c) => (
        <div key={c.id} className="rounded-md border border-border p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="font-medium text-sm">{c.name}</div>
            <Badge variant="outline" className="text-xs">{c.kind}</Badge>
          </div>
          <p className="text-xs text-muted-foreground italic">{c.script}</p>
          <Button size="sm" variant="secondary" className="w-full" onClick={() => onLaunch(c.script, c.name)}>
            Launch outbound call
          </Button>
        </div>
      ))}
    </Card>
  );
}