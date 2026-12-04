"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { submitEnquiry, type EnquiryState } from "@/app/(site)/contact/actions";
import { checkEmail, checkMessage, checkName, checkPhone, type Check } from "@/lib/enquiry-validation";

type Props = {
  labels: Record<string, string>;
  interests: { value: string; label: string }[];
  defaultInterest?: string;
};

/** Centre-screen pop-up that confirms the enquiry was sent (or says why it was not). */
function Popup({ kind, title, text, close, onClose }: { kind: "ok" | "error"; title: string; text: string; close: string; onClose: () => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    btn.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  // Rendered straight into <body> so no animated parent can trap it inside the form's box
  return createPortal(
    <div className="popup-backdrop" onClick={onClose}>
      <div className={`popup ${kind}`} role="dialog" aria-modal="true" aria-labelledby="popup-title" aria-describedby="popup-text" onClick={(e) => e.stopPropagation()}>
        <span className="popup-icon" aria-hidden>
          {kind === "ok" ? (
            <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M12 7v6M12 17h.01" />
            </svg>
          )}
        </span>
        <h2 id="popup-title" className="h3">
          {title}
        </h2>
        <p id="popup-text">{text}</p>
        <button ref={btn} type="button" className="btn" onClick={onClose} suppressHydrationWarning>
          {close}
        </button>
      </div>
    </div>,
    document.body
  );
}

export default function ContactForm({ labels, interests, defaultInterest }: Props) {
  // "?interest=<business>" pre-selects that business once the page is open
  const interestRef = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    const slug = defaultInterest || new URLSearchParams(window.location.search).get("interest");
    const label = interests.find((i) => i.value === slug)?.label;
    if (label && interestRef.current) interestRef.current.value = label;
  }, [defaultInterest, interests]);
  const [state, action, pending] = useActionState<EnquiryState, FormData>(submitEnquiry, { ok: false });

  // Show the pop-up each time a send finishes: success, or a sending error (not field-by-field mistakes)
  const [popup, setPopup] = useState<null | "ok" | "error">(null);
  useEffect(() => {
    if (state.ok) setPopup("ok");
    else if (state.error && !state.errors) setPopup("error");
  }, [state]);
  const close = () => setPopup(null);

  // Instant checks while typing: a field is checked when the visitor leaves it, and re-checked as they fix it.
  // null = checked and fine (hides an older message from the server).
  const CHECKS: Record<string, (v: string) => Check> = { name: checkName, email: checkEmail, phone: checkPhone, message: checkMessage };
  const [local, setLocal] = useState<Record<string, Check | null>>({});
  useEffect(() => setLocal({}), [state]);
  const check = (k: string, v: string) => {
    const r = CHECKS[k](v);
    setLocal((o) => ({ ...o, [k]: r.ok ? null : r }));
  };
  const onBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.target.value.trim() || e.target.name !== "phone") check(e.target.name, e.target.value);
  };
  const onInput = (e: React.FormEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const t = e.currentTarget;
    if (local[t.name]) check(t.name, t.value); // only re-check fields already showing a problem
  };
  const emailRef = useRef<HTMLInputElement>(null);
  const applySuggestion = (v: string) => {
    if (emailRef.current) emailRef.current.value = v;
    check("email", v);
  };
  const closeLabel = labels.popupClose || "Close";

  const popupEl =
    popup === "ok" ? (
      <Popup kind="ok" title={labels.successTitle} text={labels.successText} close={closeLabel} onClose={close} />
    ) : popup === "error" && state.error ? (
      <Popup kind="error" title={labels.errorTitle || "Message not sent"} text={state.error} close={closeLabel} onClose={close} />
    ) : null;

  if (state.ok)
    return (
      <>
        {popupEl}
        <div className="form-success" data-edit="form.successTitle">
          <h2 className="h2">{labels.successTitle}</h2>
          <p>{labels.successText}</p>
        </div>
      </>
    );

  const err = (k: string) => {
    const l = local[k];
    if (l === null) return null;
    const message = l && !l.ok ? l.message : state.errors?.[k];
    const suggestion = l && !l.ok ? l.suggestion : state.suggestions?.[k];
    if (!message) return null;
    return (
      <span className="err" role="alert">
        {message}
        {suggestion ? (
          <button type="button" className="err-fix" onClick={() => applySuggestion(suggestion)} suppressHydrationWarning>
            Use {suggestion}
          </button>
        ) : null}
      </span>
    );
  };
  const def = interests.find((i) => i.value === defaultInterest)?.label || "";

  return (
    <>
      {popupEl}
      <form
        className="form"
        noValidate
        onSubmit={(e) => {
          // Send without letting the browser/React clear the fields, so nothing typed is lost if a field needs fixing
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          startTransition(() => action(fd));
        }}
      >
        <div className="field">
          <label htmlFor="f-name" data-edit="form.name">{labels.name}</label>
          <input suppressHydrationWarning id="f-name" name="name" autoComplete="name" required onBlur={onBlur} onInput={onInput} aria-invalid={!!err("name")} />
          {err("name")}
        </div>
        <div className="field">
          <label htmlFor="f-email" data-edit="form.email">{labels.email}</label>
          <input suppressHydrationWarning id="f-email" name="email" type="email" autoComplete="email" required ref={emailRef} onBlur={onBlur} onInput={onInput} aria-invalid={!!err("email")} />
          {err("email")}
        </div>
        <div className="field">
          <label htmlFor="f-phone" data-edit="form.phone">{labels.phone}</label>
          <input suppressHydrationWarning id="f-phone" name="phone" type="tel" autoComplete="tel" onBlur={onBlur} onInput={onInput} aria-invalid={!!err("phone")} />
          {err("phone")}
        </div>
        <div className="field">
          <label htmlFor="f-company" data-edit="form.company">{labels.company}</label>
          <input suppressHydrationWarning id="f-company" name="company" autoComplete="organization" />
        </div>
        <div className="field full">
          <label htmlFor="f-interest" data-edit="form.interestLabel">{labels.interestLabel}</label>
          <select suppressHydrationWarning id="f-interest" name="interest" defaultValue={def} ref={interestRef}>
            <option value="">{labels.generalOption}</option>
            {interests.map((i) => (
              <option key={i.value} value={i.label}>
                {i.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field full">
          <label htmlFor="f-message" data-edit="form.message">{labels.message}</label>
          <textarea suppressHydrationWarning id="f-message" name="message" required onBlur={onBlur} onInput={onInput} aria-invalid={!!err("message")} />
          {err("message")}
        </div>
        <div className="hp" aria-hidden>
          <label>
            Website <input suppressHydrationWarning name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
        <div className="form-foot full">
          <small data-edit="form.privacyNote">{state.error ? <span className="err">{state.error}</span> : labels.privacyNote}</small>
          <button suppressHydrationWarning className="btn" disabled={pending} data-edit="form.submitLabel">
            {pending ? labels.sending || "…" : labels.submitLabel}
          </button>
        </div>
      </form>
    </>
  );
}
