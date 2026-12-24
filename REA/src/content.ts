import type { Ink } from "./art/ink";
import type { SceneName } from "./art/scenes";

export const BRAND = {
  name: "Bikram",
  lab: "Consica Labs",
  suffix: "labs",
  full: "Bikram · Consica Labs",
  title: "AI Research & Systems Engineer",
  location: "Kathmandu · Nepal",
  email: "bikram@consicalabs.com",
  github: "https://github.com",
  twitter: "https://x.com",
};

export const HERO = {
  badge: "AI Research & Systems · Consica Labs",
  before: "Engineering by",
  english: "Bikram",
  native: "बिक्रम",
  after: "at Consica Labs",
  line: "Designing compact, sub-50MB AI models, sensory interfaces, and exploratory visual computing that run on-device everywhere.",
  chips: [
    { label: "On-Device Neural Models", icon: "cpu" },
    { label: "Speech & Audio AI", icon: "mic" },
    { label: "Visual Computing & WebGL", icon: "sparkles" },
    { label: "Kathmandu, Nepal", icon: "mountain" },
  ],
};

export type Medium = "Text" | "Speech" | "Image" | "Code";

export interface Model {
  slug: string;
  name: string;
  tagline: string;
  from: Medium;
  to: Medium;
  ink: Ink;
  summary: string;
  metrics: { label: string; val: string }[];
  highlight: string;
}

export const MODELS: Model[] = [
  {
    slug: "glyph-ocr",
    name: "Glyph OCR",
    tagline: "Multilingual Document Vision",
    from: "Image",
    to: "Text",
    ink: "red",
    summary:
      "A fast vision model extracting Devanagari and English text from degraded notebook pages, handwritten receipts, and historical scans without cloud roundtrips.",
    metrics: [
      { label: "Model Size", val: "18.4 MB" },
      { label: "CER (Nepali)", val: "1.42%" },
      { label: "Latency", val: "32ms / line" },
    ],
    highlight: "Trained on real handwritten archives & synthetic degraded manuscripts across South Asia.",
  },
  {
    slug: "shrota-asr",
    name: "Shrota ASR",
    tagline: "Streaming Speech-to-Text",
    from: "Speech",
    to: "Text",
    ink: "amber",
    summary:
      "Conformer-CTC acoustic encoder trained on conversational Nepali dialects. Streams clean, punctuation-aware transcripts on consumer smartphones.",
    metrics: [
      { label: "Weights", val: "9.2 MB" },
      { label: "WER", val: "8.1%" },
      { label: "RTFx", val: "0.14x (WASM)" },
    ],
    highlight: "Zero cloud telemetry. Runs directly inside browser WebAssembly with SIMD acceleration.",
  },
  {
    slug: "sakhiya-tts",
    name: "Sakhiya TTS",
    tagline: "Neural Acoustic Voice Synthesis",
    from: "Text",
    to: "Speech",
    ink: "pink",
    summary:
      "End-to-end multi-speaker speech synthesizer capturing natural Nepali cadence, breath pauses, and tonal nuances with controllable emotion.",
    metrics: [
      { label: "Size", val: "14.6 MB" },
      { label: "Sample Rate", val: "24 kHz" },
      { label: "Speakers", val: "4 Accents" },
    ],
    highlight: "Lightweight VITS architecture tuned for expressive reading of literary prose and dialog.",
  },
  {
    slug: "transliteration-lm",
    name: "Transliteration LM",
    tagline: "Phonetic Language Model",
    from: "Text",
    to: "Text",
    ink: "blue",
    summary:
      "Sub-word neural transducer turning informal Romanized Nepali (Roman-English phonetic typing) into grammatically accurate Devanagari script.",
    metrics: [
      { label: "Size", val: "4.2 MB" },
      { label: "Vocabulary", val: "64k tokens" },
      { label: "Inference", val: "4ms / word" },
    ],
    highlight: "Handles colloquial shorthand, regional vowel elision, and code-mixed English loanwords.",
  },
];

export interface ResearchItem {
  id: string;
  title: string;
  subtitle: string;
  date: string;
  ink: Ink;
  scene: SceneName;
  readTime: string;
  abstract: string;
  keyFinding: string;
}

export const RESEARCH: ResearchItem[] = [
  {
    id: "transliteration-heuristics",
    title: "Who decides how you write Nepali?",
    subtitle: "Resolving phonetic ambiguity in informal Roman-to-Devanagari text",
    date: "2026",
    ink: "blue",
    scene: "boat",
    readTime: "8 min read",
    abstract:
      "Informal texting in Roman characters produces non-standard spellings with heavy vowel omission. We present an n-gram beam search transducer with a morphological constraint layer that predicts user intent while preserving dialect nuances.",
    keyFinding: "Contextual n-gram gating reduces typing correction rate by 41% compared to static dictionary maps.",
  },
  {
    id: "tiny-voice-models",
    title: "What do we mean by a small voice model?",
    subtitle: "Shrinking end-to-end neural TTS into single-digit megabytes on mobile ARM",
    date: "2026",
    ink: "pink",
    scene: "balloon",
    readTime: "11 min read",
    abstract:
      "Deploying acoustic synthesis to users on 3G networks demands sub-15MB footprints. We distill multi-band HiFi-GAN generators into a 4-bit integer quantized pipeline running at 4x real-time on Cortex-A55 cores.",
    keyFinding: "Structured weight pruning eliminates 68% of convolution channels before any perceptual MOS degradation.",
  },
  {
    id: "acoustic-robustness",
    title: "What did the model actually hear?",
    subtitle: "Noise robustness, tonal shifts, and low-resource speech recognition",
    date: "2025",
    ink: "amber",
    scene: "radio",
    readTime: "9 min read",
    abstract:
      "Evaluation of CTC decoders in real-world bus stations and market stalls across the Kathmandu valley. We introduce synthetic reverberation and acoustic augmentation that drops WER by 12 points under heavy background clamor.",
    keyFinding: "Spectral masking with synthetic urban impulse responses outperforms standard white-noise augmentation.",
  },
];

export interface PlayDemo {
  id: string;
  title: string;
  model: string;
  badge: string;
  description: string;
  sampleInput: string;
  sampleOutput: string;
  candidates?: string[];
  audioSpecs?: { pitch: string; speed: string; speaker: string };
}

export const PLAY_DEMOS: PlayDemo[] = [
  {
    id: "translit",
    title: "Live Romanized Transliteration",
    model: "Transliteration LM",
    badge: "Interactive",
    description: "Type Romanized Nepali phonetically and watch it turn into contextual Devanagari script.",
    sampleInput: "namaste sathi, aaja ko mausam dherai ramro chha!",
    sampleOutput: "नमस्ते साथी, आज को मौसम धेरै राम्रो छ!",
    candidates: ["नमस्ते", "साथी", "मौसम", "राम्रो"],
  },
  {
    id: "tts",
    title: "Neural Voice Acoustic Playback",
    model: "Sakhiya TTS",
    badge: "Interactive Sound",
    description: "Sample neural vocal synthesis with pitch, rate, and breath control.",
    sampleInput: "सगरमाथाको काखमा बसेर हामी नयाँ प्रविधिको निर्माण गर्दैछौं।",
    sampleOutput: "Audio waveform rendered at 24kHz · 3.4s duration",
    audioSpecs: { pitch: "0 semitones", speed: "1.00x", speaker: "Kavya (Female, Central Dialect)" },
  },
  {
    id: "asr",
    title: "Speech Recognition Stream",
    model: "Shrota ASR",
    badge: "Simulated Feed",
    description: "Inspect confidence scores and token alignment on a sample Nepali recording.",
    sampleInput: "Audio recording · 4.8 seconds (Kathmandu traffic background)",
    sampleOutput: "हाम्रो लक्ष्य सबै यन्त्रहरूमा चल्ने साना र छरिता मोडलहरू बनाउनु हो।",
  },
  {
    id: "ocr",
    title: "Document Line Extractor",
    model: "Glyph OCR",
    badge: "Visual Inspection",
    description: "Examine bounding boxes and character transcription on sample degraded text.",
    sampleInput: "Notebook manuscript scan (1984, aged ink, uneven illumination)",
    sampleOutput: "नेपालको प्राकृतिक सौन्दर्य र हिमालको उचाइ सदा अतुलनीय छ।",
  },
];

export const PHILOSOPHY = [
  {
    title: "Small models that run everywhere",
    desc: "Gigantic cloud models have their place, but real-world utility requires intelligence that runs on a $50 handset without network latency or server costs.",
    tag: "Ultra-Lightweight Weights",
  },
  {
    title: "Zero telemetry by design",
    desc: "Your voice, notebook pages, and personal conversations should never be uploaded to an unvetted cloud. We design local-first architectures.",
    tag: "Local-First Privacy",
  },
  {
    title: "Sensory & aesthetic craft",
    desc: "Software should feel alive. We treat typography, dithering, procedural simulation, and native scripts with the respect of traditional bookmaking.",
    tag: "Risograph & Canvas Art",
  },
];

export const NAV = [
  { label: "Systems", href: "#models" },
  { label: "Interactive Lab", href: "#playground" },
  { label: "Research", href: "#research" },
  { label: "Philosophy", href: "#philosophy" },
  { label: "Contact", href: "#contact" },
];

export const SEARCH = [
  ...MODELS.map((m) => ({ label: m.name, kind: `Model · ${m.from} to ${m.to}`, href: `#${m.slug}` })),
  ...RESEARCH.map((r) => ({ label: r.title, kind: "Research paper", href: `#${r.id}` })),
  { label: "Interactive Model Playground", kind: "Interactive Lab", href: "#playground" },
  { label: "Engineering Philosophy", kind: "Core Principles", href: "#philosophy" },
  { label: "Contact Bikram · Consica Labs", kind: "Get in touch", href: "#contact" },
  { label: "About Bikram", kind: "Biography", href: "#top" },
];
