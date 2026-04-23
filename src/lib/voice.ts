// Browser SpeechRecognition + SpeechSynthesis helpers with multilingual support.
export type Lang = "en" | "hi" | "ta";

const LANG_MAP: Record<Lang, string> = {
  en: "en-IN",
  hi: "hi-IN",
  ta: "ta-IN",
};

export function getRecognition(lang: Lang) {
  const SR =
    (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SR) return null;
  const r = new SR();
  r.lang = LANG_MAP[lang];
  r.interimResults = false;
  r.maxAlternatives = 1;
  r.continuous = false;
  return r as any;
}

export function speak(text: string, lang: Lang, onEnd?: () => void) {
  if (!text) {
    onEnd?.();
    return;
  }
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = LANG_MAP[lang];
  u.rate = 1.05;
  const voices = synth.getVoices();
  const match = voices.find((v) => v.lang === LANG_MAP[lang]) || voices.find((v) => v.lang.startsWith(lang));
  if (match) u.voice = match;
  u.onend = () => onEnd?.();
  synth.speak(u);
}

export function stopSpeaking() {
  window.speechSynthesis.cancel();
}

// Heuristic: detect language from script
export function detectLang(text: string): Lang {
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  return "en";
}