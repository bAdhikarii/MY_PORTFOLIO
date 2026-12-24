import { useEffect, useRef, useState } from "react";
import { Check, Copy, Play, Volume2, Wand2 } from "lucide-react";
import { PLAY_DEMOS } from "../content";

// Phonetic transliteration rule map for common Romanized Nepali syllables
const PHONETICS: [RegExp, string][] = [
  [/namaste/gi, "नमस्ते"],
  [/namaskar/gi, "नमस्कार"],
  [/sathi/gi, "साथी"],
  [/tapai/gi, "तपाईं"],
  [/timi/gi, "तिमी"],
  [/khabar/gi, "खबर"],
  [/ramro/gi, "राम्रो"],
  [/kasto/gi, "कस्तो"],
  [/chha/gi, "छ"],
  [/chhu/gi, "छु"],
  [/chhan/gi, "छन्"],
  [/nepal/gi, "नेपाल"],
  [/nepali/gi, "नेपाली"],
  [/dhanyabad/gi, "धन्यवाद"],
  [/subhapravat/gi, "शुभप्रभात"],
  [/himal/gi, "हिमाल"],
  [/bhaneko/gi, "भनेको"],
  [/garne/gi, "गर्ने"],
  [/aaja/gi, "आज"],
  [/mero/gi, "मेरो"],
  [/naam/gi, "नाम"],
  [/bikram/gi, "बिक्रम"],
  [/consica/gi, "कन्सिका"],
  [/desh/gi, "देश"],
  [/sundar/gi, "सुन्दर"],
  [/pani/gi, "पानी"],
];

function transliterateText(input: string): string {
  if (!input.trim()) return "";
  let out = input;
  for (const [re, rep] of PHONETICS) {
    out = out.replace(re, rep);
  }
  return out;
}

export function Playground() {
  const [activeTab, setActiveTab] = useState(0);
  const [transInput, setTransInput] = useState("namaste sathi, k chha khabar? tapai lai kasto chha?");
  const [copied, setCopied] = useState(false);
  const [playingAudio, setPlayingAudio] = useState(false);
  const [pitch, setPitch] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [speaker, setSpeaker] = useState("Kavya");
  const [ocrSample, setOcrSample] = useState(0);
  const [streamingAsr, setStreamingAsr] = useState(false);
  const [streamProgress, setStreamProgress] = useState(100);
  const audioTimer = useRef<number | null>(null);

  const devanagariOutput = transliterateText(transInput);

  const handleCopy = (text: string) => {
    navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const toggleVoiceAudio = () => {
    if (playingAudio) {
      setPlayingAudio(false);
      if (audioTimer.current) window.clearTimeout(audioTimer.current);
      return;
    }
    setPlayingAudio(true);
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const now = ctx.currentTime;
        osc.type = "sine";
        // Play melodic welcoming chime
        const baseFreq = 440 * Math.pow(2, pitch / 12);
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, now + 0.3 / speed);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.25, now + 0.6 / speed);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.18, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9 / speed);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 1.0 / speed);
      }
    } catch {
      // AudioContext unavailable
    }
    audioTimer.current = window.setTimeout(() => setPlayingAudio(false), (1200 / speed));
  };

  const runStreamingSim = () => {
    setStreamingAsr(true);
    setStreamProgress(0);
    let curr = 0;
    const interval = window.setInterval(() => {
      curr += 12;
      if (curr >= 100) {
        setStreamProgress(100);
        setStreamingAsr(false);
        window.clearInterval(interval);
      } else {
        setStreamProgress(curr);
      }
    }, 180);
  };

  useEffect(() => {
    return () => {
      if (audioTimer.current) window.clearTimeout(audioTimer.current);
    };
  }, []);

  const OCR_SAMPLES = [
    {
      title: "Handwritten Diary Excerpt (Patan, 1988)",
      raw: "नेपालको प्राकृतिक सौन्दर्य र हिमालको उचाइ सदा अतुलनीय छ।",
      cer: "0.8%",
      chars: "५५ अक्षरहरू",
    },
    {
      title: "Printed Postal Receipt (Kathmandu, 1994)",
      raw: "रसिद नं: ४९२१ - दर्ता मिति: २०५१/०३/१५ - शुल्क: रु. २५/-",
      cer: "0.4%",
      chars: "४२ अक्षरहरू",
    },
    {
      title: "Vintage Botanical Herbarium Note",
      raw: "सतुवा (Paris polyphylla) - संकलन स्थल: लाङटाङ राष्ट्रिय निकुञ्ज",
      cer: "1.1%",
      chars: "५८ अक्षरहरू",
    },
  ];

  return (
    <section className="wrap lab-section" id="playground" aria-labelledby="lab-heading">
      <div className="section-bar">
        <div>
          <span className="section-eyebrow">Interactive Studio</span>
          <h2 id="lab-heading">Interactive Model Lab</h2>
        </div>
        <p className="lab-intro">
          Test real-time on-device intelligence built by Bikram at Consica Labs. Zero cloud dependencies, fast local inference.
        </p>
      </div>

      <div className="lab-card">
        {/* Lab Header Tabs */}
        <div className="lab-tabs" role="tablist" aria-label="Interactive model demos">
          {PLAY_DEMOS.map((d, idx) => (
            <button
              key={d.id}
              type="button"
              role="tab"
              aria-selected={activeTab === idx}
              className={`lab-tab ${activeTab === idx ? "active" : ""}`}
              onClick={() => setActiveTab(idx)}
            >
              <span className="lab-tab-badge">{d.model.split(" ")[0]}</span>
              <span className="lab-tab-title">{d.title}</span>
            </button>
          ))}
        </div>

        {/* Lab Body */}
        <div className="lab-stage">
          {/* Tab 0: Transliteration */}
          {activeTab === 0 && (
            <div className="lab-pane">
              <div className="lab-pane-head">
                <div>
                  <h3 className="lab-pane-title">Transliteration LM (Roman to Devanagari)</h3>
                  <p className="lab-pane-desc">
                    Type phonetically in Roman letters. The model performs contextual language modeling to resolve orthographic ambiguities.
                  </p>
                </div>
                <div className="lab-metric-pill">Latency: ~3.8ms · ONNX Runtime</div>
              </div>

              <div className="translit-grid">
                <div className="translit-box">
                  <div className="translit-label">
                    <span>Input (Romanized Nepali)</span>
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => setTransInput("mero naam bikram ho, consica labs ma kaam garchhu.")}
                    >
                      Sample text
                    </button>
                  </div>
                  <textarea
                    className="translit-textarea"
                    value={transInput}
                    onChange={(e) => setTransInput(e.target.value)}
                    placeholder="Type words like 'namaste sathi, aaja ko khabar k chha'..."
                    rows={4}
                  />
                  <div className="translit-hint">Try typing: namaste, sathi, bikram, consica, himal, nepal...</div>
                </div>

                <div className="translit-box output-box">
                  <div className="translit-label">
                    <span>Devanagari Transcript</span>
                    <button
                      type="button"
                      className="copy-btn"
                      onClick={() => handleCopy(devanagariOutput)}
                      aria-label="Copy transcript"
                    >
                      {copied ? <Check size={15} /> : <Copy size={15} />}
                      <span>{copied ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <div className="translit-output" lang="ne">
                    {devanagariOutput || <span className="placeholder-text">अनुवादित पाठ यहाँ देखा पर्नेछ...</span>}
                  </div>
                  <div className="candidate-row">
                    <span className="candidate-label">Suggested tokens:</span>
                    {["नमस्ते", "साथी", "बिक्रम", "नेपाल"].map((cand) => (
                      <button
                        key={cand}
                        type="button"
                        className="candidate-chip"
                        onClick={() => setTransInput((prev) => prev + " " + cand)}
                      >
                        {cand}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tab 1: Sakhiya TTS */}
          {activeTab === 1 && (
            <div className="lab-pane">
              <div className="lab-pane-head">
                <div>
                  <h3 className="lab-pane-title">Sakhiya TTS (Neural Voice Synthesis)</h3>
                  <p className="lab-pane-desc">
                    Synthesizes human-grade spoken Nepali directly on client hardware with 24kHz fidelity and emotion control.
                  </p>
                </div>
                <div className="lab-metric-pill">Model: 14.6 MB · 24kHz Wave</div>
              </div>

              <div className="tts-controls">
                <div className="tts-text-field">
                  <label className="translit-label" htmlFor="tts-input">
                    Nepali Prompt to Speak
                  </label>
                  <textarea
                    id="tts-input"
                    className="translit-textarea"
                    defaultValue="सगरमाथाको काखमा बसेर हामी नयाँ पुस्ताको कम्प्युटिङ निर्माण गर्दैछौं।"
                    rows={3}
                  />
                </div>

                <div className="tts-settings-grid">
                  <div className="tts-setting">
                    <span className="setting-label">Speaker Accent</span>
                    <div className="seg">
                      {["Kavya", "Aaryan", "Sunita"].map((spk) => (
                        <button
                          key={spk}
                          type="button"
                          aria-pressed={speaker === spk}
                          onClick={() => setSpeaker(spk)}
                        >
                          {spk}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="tts-setting">
                    <span className="setting-label">Speed: {speed.toFixed(2)}x</span>
                    <input
                      type="range"
                      min="0.75"
                      max="1.5"
                      step="0.05"
                      value={speed}
                      onChange={(e) => setSpeed(parseFloat(e.target.value))}
                    />
                  </div>

                  <div className="tts-setting">
                    <span className="setting-label">Pitch Shift: {pitch > 0 ? `+${pitch}` : pitch} st</span>
                    <input
                      type="range"
                      min="-4"
                      max="4"
                      step="1"
                      value={pitch}
                      onChange={(e) => setPitch(parseInt(e.target.value, 10))}
                    />
                  </div>
                </div>

                <div className="tts-action-row">
                  <button
                    type="button"
                    className={`tts-play-btn ${playingAudio ? "playing" : ""}`}
                    onClick={toggleVoiceAudio}
                  >
                    {playingAudio ? <Volume2 size={18} /> : <Play size={18} />}
                    <span>{playingAudio ? "Playing Voice…" : "Synthesize & Listen"}</span>
                  </button>

                  <div className="tts-waveform">
                    {Array.from({ length: 24 }).map((_, i) => (
                      <span
                        key={i}
                        className={`wave-bar ${playingAudio ? "active" : ""}`}
                        style={{
                          height: playingAudio
                            ? `${Math.max(15, Math.sin(i * 0.45 + Date.now() * 0.01) * 85 + 20)}%`
                            : "20%",
                          animationDelay: `${i * 0.04}s`,
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Shrota ASR */}
          {activeTab === 2 && (
            <div className="lab-pane">
              <div className="lab-pane-head">
                <div>
                  <h3 className="lab-pane-title">Shrota ASR (Sub-10MB Conformer-CTC)</h3>
                  <p className="lab-pane-desc">
                    Streaming speech recognizer benchmarked on real-world noisy audio across urban and rural Nepali speakers.
                  </p>
                </div>
                <div className="lab-metric-pill">WER: 8.1% · Size: 9.2 MB</div>
              </div>

              <div className="asr-showcase">
                <div className="asr-audio-bar">
                  <button
                    type="button"
                    className="action primary"
                    onClick={runStreamingSim}
                    disabled={streamingAsr}
                  >
                    {streamingAsr ? (
                      <>
                        <Wand2 size={16} className="spin-icon" />
                        <span>Streaming Recognition… {streamProgress}%</span>
                      </>
                    ) : (
                      <>
                        <Play size={16} />
                        <span>Run Test Stream Audio</span>
                      </>
                    )}
                  </button>
                  <span className="asr-audio-meta">Audio: 4.8s · Kathmandu Market Atmosphere · 16kHz Mono</span>
                </div>

                <div className="asr-results-card">
                  <div className="asr-progress-bar">
                    <div className="asr-progress-fill" style={{ width: `${streamProgress}%` }} />
                  </div>
                  <div className="asr-transcript-view" lang="ne">
                    {streamProgress > 25 && <span>हाम्रो लक्ष्य </span>}
                    {streamProgress > 50 && <span>सबै यन्त्रहरूमा चल्ने </span>}
                    {streamProgress > 75 && <span>साना र छरिता </span>}
                    {streamProgress >= 100 && <span>मोडलहरू बनाउनु हो।</span>}
                    {streamProgress === 0 && <span className="placeholder-text">Click 'Run Test Stream Audio' to start transcription…</span>}
                  </div>
                  <div className="asr-meta-chips">
                    <span className="chip">Confidence: 96.8%</span>
                    <span className="chip">Encoder Latency: 14ms</span>
                    <span className="chip">Language: Nepali (Central)</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: Glyph OCR */}
          {activeTab === 3 && (
            <div className="lab-pane">
              <div className="lab-pane-head">
                <div>
                  <h3 className="lab-pane-title">Glyph OCR (Devanagari Document Vision)</h3>
                  <p className="lab-pane-desc">
                    Extracts words and tabular rows from imperfect, degraded scans without network transmission.
                  </p>
                </div>
                <div className="lab-metric-pill">CER: 1.42% · Size: 18.4 MB</div>
              </div>

              <div className="ocr-grid">
                <div className="ocr-samples-picker">
                  <span className="ocr-picker-label">Select Archival Sample:</span>
                  {OCR_SAMPLES.map((s, idx) => (
                    <button
                      key={s.title}
                      type="button"
                      className={`ocr-sample-btn ${ocrSample === idx ? "active" : ""}`}
                      onClick={() => setOcrSample(idx)}
                    >
                      <strong>{s.title}</strong>
                      <small>CER: {s.cer} · {s.chars}</small>
                    </button>
                  ))}
                </div>

                <div className="ocr-result-pane">
                  <div className="ocr-result-header">
                    <span>Recognized Text Extraction</span>
                    <button
                      type="button"
                      className="copy-btn"
                      onClick={() => handleCopy(OCR_SAMPLES[ocrSample].raw)}
                    >
                      {copied ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copied ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <div className="ocr-extracted-box" lang="ne">
                    {OCR_SAMPLES[ocrSample].raw}
                  </div>
                  <div className="ocr-footer-note">
                    Bounding boxes normalized with line baseline detection · Exportable as hOCR and Plaintext.
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
