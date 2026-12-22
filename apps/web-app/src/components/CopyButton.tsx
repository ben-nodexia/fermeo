import { useState } from 'react';
import { Check, Copy } from '@phosphor-icons/react';

interface Props {
  text: string;
  label?: string;
  copiedLabel?: string;
  onCopied?: () => void;
}

export function CopyButton({ text, label = 'Copier', copiedLabel = 'Copié', onCopied }: Props) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    onCopied?.();
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <button type="button" className={`copy-btn ${copied ? 'copied' : ''}`} onClick={handleCopy}>
      <span className="morph-icon-wrap" aria-hidden="true">
        <Copy size={14} weight="regular" className="ic-default" />
        <Check size={14} weight="bold" className="ic-done" />
      </span>
      {label && <span>{copied ? copiedLabel : label}</span>}
    </button>
  );
}
