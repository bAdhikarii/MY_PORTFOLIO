import { useState, type FormEvent } from "react";
import { LuArrowLeft, LuBuilding2, LuCheck, LuCopy, LuMail, LuMapPin, LuSend } from "react-icons/lu";
import { EMAIL, PROFILE, WEBSITE } from "../data/content";
import Sky from "./Sky";

interface Props {
  dark: boolean;
  calm: boolean;
}

type Field = "name" | "email" | "message";
type Errors = Partial<Record<Field, string>>;

const fieldCls =
  "mt-1.5 w-full rounded-lg border border-line bg-panel px-3 py-2 text-sm text-ink transition-colors duration-200 placeholder:text-dim/60 focus:border-hot focus:bg-paper disabled:opacity-60";
const labelCls = "font-mono text-[11px] uppercase tracking-wider text-dim";
const errorCls = "mt-1.5 text-xs text-red-600 dark:text-red-400";

/**
 * Contact page — route "#/contact".
 * The site is a single static file with no backend, so the form composes a
 * pre-filled email in the visitor's mail app (mailto:) and offers a copy fallback.
 */
export default function ContactPage({ dark, calm }: Props) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [mailto, setMailto] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const subjectLine = subject.trim() || (name.trim() ? `Hello from ${name.trim()}` : "Hello from your website");
  const body = `${message}\n\n— ${name}\n${email}`;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next: Errors = {};
    if (!name.trim()) next.name = "Please tell me your name.";
    if (!email.trim()) next.email = "Please add an email so I can reply.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = "That email address doesn't look right.";
    if (!message.trim()) next.message = "Please write a short message.";
    else if (message.trim().length < 10) next.message = "A little more detail helps — at least 10 characters.";
    setErrors(next);
    if (Object.keys(next).length) {
      const first = (["name", "email", "message"] as Field[]).find((k) => next[k]);
      if (first) (document.getElementById(`contact-${first}`) as HTMLElement | null)?.focus();
      return;
    }
    const url = `mailto:${EMAIL}?subject=${encodeURIComponent(subjectLine)}&body=${encodeURIComponent(body)}`;
    setMailto(url);
    setCopied(false);
    setCopyFailed(false);
    // Hand the message over to the visitor's email client
    window.location.href = url;
  };

  const onCopy = async () => {
    const text = `To: ${EMAIL}\nSubject: ${subjectLine}\n\n${message}\n\n— ${name} (${email})`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setCopyFailed(false);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopyFailed(true);
    }
  };

  const invalid = (f: Field) => (errors[f] ? true : undefined);
  const describedBy = (f: Field) => (errors[f] ? `contact-${f}-error` : undefined);

  return (
    <section className="pt-4" aria-labelledby="contact-title">
      <Sky dark={dark} calm={calm} className="h-32 rounded-lg border-b border-line sm:h-40" />

      <div className="reveal pb-2 pt-5 [--d:.05s]">
        <a href="#/" data-sound="tick" data-cursor="back home" className="chip">
          <LuArrowLeft className="size-4" aria-hidden="true" />
          Back
        </a>

        <p className="mt-9 font-mono text-[11px] uppercase tracking-wider text-dim">Contact</p>
        <h1 id="contact-title" className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl">
          Let&apos;s talk
        </h1>
        <p className="mt-3 max-w-xl leading-7 text-ink/85">
          Have a project, collaboration, speaking invite, or question about my work or Consica Labs? Write a message
          below and I&apos;ll get back to you.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <a href={`mailto:${EMAIL}`} data-sound="tick-off" data-cursor="say hi" className="chip">
            <LuMail className="size-4" aria-hidden="true" />
            {EMAIL}
          </a>
          <span className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-line px-3 text-sm text-dim">
            <LuMapPin className="size-4" aria-hidden="true" />
            {PROFILE.location}
          </span>
          <a
            href={WEBSITE}
            target="_blank"
            rel="noopener noreferrer"
            data-sound="tick"
            data-cursor="open consica labs"
            className="chip"
          >
            <LuBuilding2 className="size-4" aria-hidden="true" />
            Consica Labs
          </a>
        </div>
      </div>

      <div className="border-t border-line pb-12 pt-8">
        <form onSubmit={onSubmit} noValidate className="reveal [--d:.15s]">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="contact-name" className={labelCls}>
                Name <span aria-hidden="true">*</span>
              </label>
              <input
                id="contact-name"
                name="name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errors.name) setErrors((p) => ({ ...p, name: undefined }));
                }}
                aria-invalid={invalid("name")}
                aria-describedby={describedBy("name")}
                placeholder="Your name"
                className={fieldCls}
              />
              {errors.name && (
                <p id="contact-name-error" className={errorCls}>
                  {errors.name}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="contact-email" className={labelCls}>
                Email <span aria-hidden="true">*</span>
              </label>
              <input
                id="contact-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errors.email) setErrors((p) => ({ ...p, email: undefined }));
                }}
                aria-invalid={invalid("email")}
                aria-describedby={describedBy("email")}
                placeholder="you@example.com"
                className={fieldCls}
              />
              {errors.email && (
                <p id="contact-email-error" className={errorCls}>
                  {errors.email}
                </p>
              )}
            </div>
          </div>

          <div className="mt-5">
            <label htmlFor="contact-subject" className={labelCls}>
              Subject
            </label>
            <input
              id="contact-subject"
              name="subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="What is this about?"
              className={fieldCls}
            />
          </div>

          <div className="mt-5">
            <label htmlFor="contact-message" className={labelCls}>
              Message <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="contact-message"
              name="message"
              rows={6}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (errors.message) setErrors((p) => ({ ...p, message: undefined }));
              }}
              aria-invalid={invalid("message")}
              aria-describedby={describedBy("message")}
              placeholder="Tell me a bit about your project, idea or question…"
              className={`${fieldCls} resize-y leading-relaxed`}
            />
            {errors.message && (
              <p id="contact-message-error" className={errorCls}>
                {errors.message}
              </p>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              data-sound="tick"
              data-cursor="send message"
              className="chip border-hot bg-hot text-paper hover:border-hot hover:bg-hot/85 hover:text-paper"
            >
              <LuSend className="size-4" aria-hidden="true" />
              Send message
            </button>
            <button type="button" onClick={onCopy} data-sound="tick" data-cursor="copy message" className="chip">
              {copied ? <LuCheck className="size-4" aria-hidden="true" /> : <LuCopy className="size-4" aria-hidden="true" />}
              {copied ? "Copied" : "Copy message"}
            </button>
            <p role="status" aria-live="polite" className="text-sm text-dim">
              {copyFailed ? "Couldn't copy — please select the text manually." : ""}
            </p>
          </div>

          <p className="mt-3 text-xs text-dim">
            Your message opens in your own email app — nothing is sent until you press send there.
          </p>

          {mailto && (
            <div className="mt-6 rounded-xl border border-line bg-panel p-4" role="status" aria-live="polite">
              <p className="flex items-center gap-2 text-sm font-medium text-ink">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-hot text-paper">
                  <LuCheck className="size-3" aria-hidden="true" />
                </span>
                Your email app should be opening with the message ready to send.
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-dim">
                If nothing opened, use the buttons below, or email{" "}
                <a
                  href={`mailto:${EMAIL}`}
                  data-sound="tick-off"
                  className="text-ink underline decoration-line underline-offset-2 transition-colors hover:decoration-current"
                >
                  {EMAIL}
                </a>{" "}
                directly.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={mailto} data-sound="tick" data-cursor="open email app" className="chip">
                  <LuMail className="size-4" aria-hidden="true" />
                  Open email app again
                </a>
                <button type="button" onClick={onCopy} data-sound="tick" data-cursor="copy message" className="chip">
                  {copied ? <LuCheck className="size-4" aria-hidden="true" /> : <LuCopy className="size-4" aria-hidden="true" />}
                  {copied ? "Copied" : "Copy message"}
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </section>
  );
}
