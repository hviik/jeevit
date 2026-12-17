import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyEmail({
  value,
  label,
  text,
}: {
  value: string;
  label: string;
  text?: string;
}) {
  const [feedback, setFeedback] = useState("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(value);
      setFeedback("Copied");
    } catch {
      setFeedback("Copy failed. Try again.");
    }
    timer.current = window.setTimeout(() => setFeedback(""), 1500);
  }

  return (
    <button
      type="button"
      className="copy-email"
      aria-label={label}
      title={feedback || label}
      onClick={copy}
    >
      {feedback === "Copied" ? (
        <Check aria-hidden="true" />
      ) : (
        <Copy aria-hidden="true" />
      )}
      {text && <span>{text}</span>}
      <span className="sr-only" role="status">
        {feedback}
      </span>
    </button>
  );
}
