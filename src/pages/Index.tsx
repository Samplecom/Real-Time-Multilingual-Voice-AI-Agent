import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Mic, MicOff, Send } from "lucide-react";
import { VoiceOrb } from "@/components/VoiceOrb";
import { TracePanel } from "@/components/TracePanel";
import { CampaignPanel } from "@/components/CampaignPanel";
import { detectLang, getRecognition, speak, stopSpeaking, type Lang } from "@/lib/voice";
import { toast } from "sonner";

type Msg = { role: "user" | "assistant" | "system"; content: string; lang?: Lang };

export default function Index() {
  const [phone, setPhone] = useState("+919999900001");
  const [name, setName] = useState("Aarav");
  const [lang, setLang] = useState<Lang>("en");
  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [trace, setTrace] = useState<any[]>([]);
  const [latency, setLatency] = useState<number | null>(null);
  const [orb, setOrb] = useState<"idle" | "listening" | "thinking" | "speaking">("idle");
  const [textInput, setTextInput] = useState("");
  const [listening, setListening] = useState(false);
  const recRef = useRef<any>(null);
  const t0Ref = useRef<number>(0);

  useEffect(() => {
    // warm up voices
    window.speechSynthesis.getVoices();
  }, []);

  async function send(userText: string, channel: "inbound" | "outbound" = "inbound", openingLine?: string) {
    if (!userText.trim()) return;
    const detected = detectLang(userText);
    setLang(detected);
    setMessages((m) => [...m, { role: "user", content: userText, lang: detected }]);
    setOrb("thinking");
    t0Ref.current = performance.now();

    const { data, error } = await supabase.functions.invoke("voice-agent", {
      body: { phone, name, conversation_id: convId, user_text: userText, channel },
    });
    if (error || !data) {
      toast.error("Agent error: " + (error?.message ?? "unknown"));
      setOrb("idle");
      return;
    }
    if (data.error === "rate_limited") { toast.error("Rate limit — wait a moment."); setOrb("idle"); return; }
    if (data.error === "payment_required") { toast.error("Add credits to Lovable AI workspace."); setOrb("idle"); return; }

    setConvId(data.conversation_id);
    setLatency(data.latency_ms + Math.round(performance.now() - t0Ref.current - data.latency_ms));
    setTrace(data.trace ?? []);
    const replyLang = detectLang(data.reply || "") || (data.language as Lang);
    const finalReply = openingLine ? `${openingLine} ${data.reply}` : data.reply;
    setMessages((m) => [...m, { role: "assistant", content: finalReply, lang: replyLang }]);
    setOrb("speaking");
    speak(finalReply, replyLang, () => setOrb("idle"));
  }

  function toggleMic() {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      setOrb("idle");
      return;
    }
    const r = getRecognition(lang);
    if (!r) {
      toast.error("Speech recognition not supported. Use Chrome.");
      return;
    }
    stopSpeaking();
    recRef.current = r;
    r.onstart = () => { setOrb("listening"); setListening(true); };
    r.onerror = (e: any) => { toast.error("Mic error: " + e.error); setListening(false); setOrb("idle"); };
    r.onend = () => { setListening(false); };
    r.onresult = (e: any) => {
      const text = e.results[0][0].transcript;
      setListening(false);
      send(text);
    };
    r.start();
  }

  function launchOutbound(script: string, campaignName: string) {
    const opening = script.replace("{{name}}", name || "there");
    setMessages([{ role: "assistant", content: opening, lang: "en" }]);
    setConvId(null);
    setTrace([]);
    speak(opening, "en", () => {
      toast.info(`Outbound call started: ${campaignName}. Press the mic to respond.`);
      setOrb("idle");
    });
    setOrb("speaking");
  }

  return (
    <div className="min-h-screen text-foreground" style={{ background: "var(--gradient-hero)" }}>
      <div className="container mx-auto py-8 px-4 max-w-7xl">
        <header className="mb-6">
          <h1 className="text-3xl font-bold tracking-tight">
            Aarogya · <span className="text-primary">Voice AI</span> Receptionist
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Real-time multilingual (EN · हिं · தமிழ்) clinical appointment agent · tool-calling · cross-session memory
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: patient + campaigns */}
          <div className="lg:col-span-3 space-y-4">
            <Card className="p-4 bg-card/50 backdrop-blur space-y-3">
              <h3 className="font-semibold">Patient</h3>
              <div>
                <label className="text-xs text-muted-foreground">Phone (identity)</label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground">Name</label>
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="flex gap-2">
                {(["en", "hi", "ta"] as Lang[]).map((l) => (
                  <Button key={l} variant={lang === l ? "default" : "outline"} size="sm" onClick={() => setLang(l)}>
                    {l.toUpperCase()}
                  </Button>
                ))}
              </div>
              <Button variant="ghost" size="sm" className="w-full" onClick={() => { setConvId(null); setMessages([]); setTrace([]); setLatency(null); }}>
                New session
              </Button>
            </Card>
            <CampaignPanel onLaunch={launchOutbound} />
          </div>

          {/* Center: orb + chat */}
          <div className="lg:col-span-6 space-y-4">
            <Card className="p-6 bg-card/50 backdrop-blur flex flex-col items-center">
              <VoiceOrb state={orb} />
              <div className="flex gap-3 mt-4">
                <Button onClick={toggleMic} size="lg" variant={listening ? "destructive" : "default"} className="rounded-full px-6">
                  {listening ? <MicOff className="mr-2 h-5 w-5" /> : <Mic className="mr-2 h-5 w-5" />}
                  {listening ? "Stop" : "Talk"}
                </Button>
                <Button variant="outline" size="lg" onClick={() => stopSpeaking()}>
                  Interrupt
                </Button>
              </div>
              <p className="text-xs text-muted-foreground mt-3">
                Tap Talk and say e.g. <span className="text-foreground">"Book me with a cardiologist tomorrow morning"</span>
              </p>
            </Card>

            <Card className="p-4 bg-card/50 backdrop-blur">
              <ScrollArea className="h-[280px] pr-2">
                <div className="space-y-2">
                  {messages.length === 0 && (
                    <p className="text-xs text-muted-foreground text-center py-8">
                      No messages yet. Start by saying hello in English, Hindi, or Tamil.
                    </p>
                  )}
                  {messages.map((m, i) => (
                    <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${
                          m.role === "user" ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"
                        }`}
                      >
                        {m.lang && <Badge variant="outline" className="mr-2 text-[10px]">{m.lang}</Badge>}
                        {m.content}
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
              <form
                className="flex gap-2 mt-3"
                onSubmit={(e) => { e.preventDefault(); const t = textInput; setTextInput(""); send(t); }}
              >
                <Input value={textInput} onChange={(e) => setTextInput(e.target.value)} placeholder="Or type a message…" />
                <Button type="submit" size="icon"><Send className="h-4 w-4" /></Button>
              </form>
            </Card>
          </div>

          {/* Right: trace */}
          <div className="lg:col-span-3">
            <TracePanel trace={trace} latency={latency} />
          </div>
        </div>

        <footer className="mt-8 text-xs text-muted-foreground text-center">
                   Real-Time Multilingual Voice AI Agent

        </footer>
      </div>
    </div>
  );
}
