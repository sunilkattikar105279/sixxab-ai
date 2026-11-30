// Share buttons for the CxO Network's public pages: plain links to each platform's own share page (opened only when
// clicked), a copy-link button and, on phones, the system share sheet. No third-party scripts or tracking pixels.
import React, { useEffect, useState } from 'react';
import { PLATFORMS, PLATFORM_LABEL, SHARE_PAGES, shareUrl, taggedUrl, type Platform, type SharePage } from './cxoShare';

const ICON: Record<Platform, React.ReactNode> = {
  linkedin: <path d="M4.5 9h3v10.5h-3zM6 4.5a1.75 1.75 0 1 1 0 3.5 1.75 1.75 0 0 1 0-3.5zM10 9h2.9v1.5c.5-.9 1.7-1.8 3.4-1.8 3 0 3.7 2 3.7 4.6v6.2h-3v-5.5c0-1.3-.1-2.9-1.8-2.9-1.8 0-2.1 1.4-2.1 2.8v5.6H10z" />,
  whatsapp: <path d="M12 3.5a8.4 8.4 0 0 0-7.3 12.6L3.5 20.5l4.5-1.2A8.4 8.4 0 1 0 12 3.5zm0 1.6a6.8 6.8 0 1 1-3.5 12.6l-.3-.2-2.6.7.7-2.5-.2-.3A6.8 6.8 0 0 1 12 5.1zm-2.6 3.4c-.2 0-.5 0-.7.3-.3.3-1 1-1 2.3s1 2.7 1.2 2.9c.1.2 2 3.1 4.9 4.2 2.4.9 2.9.8 3.4.7.5-.1 1.7-.7 1.9-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.4l-2-1c-.3-.1-.5-.1-.7.2l-.9 1.1c-.2.2-.3.2-.6.1-.3-.2-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.5-.5.3-.5v-.5l-.9-2.2c-.2-.5-.4-.5-.6-.5z" />,
  x: <path d="M5 4.5h4.3l3.4 4.8 4.1-4.8h1.7l-5 5.8 5.5 7.7h-4.3l-3.7-5.2-4.5 5.2H4.8l5.4-6.2zm2.4 1.2 7.9 11.1h1.1L8.6 5.7z" />,
  facebook: <path d="M13.5 20.5v-7h2.4l.4-2.8h-2.8V8.9c0-.8.2-1.4 1.4-1.4h1.5V5a19 19 0 0 0-2.2-.1c-2.2 0-3.7 1.3-3.7 3.8v2H8v2.8h2.5v7z" />,
};

export function ShareBar({ page, label = 'Share this page', center }: { page: SharePage; label?: string; center?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [native, setNative] = useState(false);
  useEffect(() => setNative(typeof navigator !== 'undefined' && typeof navigator.share === 'function'), []);
  const info = SHARE_PAGES[page];

  async function copy() {
    const url = taggedUrl(page, 'copy', 'share');
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt('Copy this link', url);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <div className={`cxl-share${center ? ' cxl-share-center' : ''}`} role="group" aria-label={label}>
      <span className="cxl-share-k">{label}</span>
      <div className="cxl-share-row">
        {native && (
          <button type="button" className="cxl-share-btn" onClick={() => void navigator.share({ title: info.title, text: info.text, url: taggedUrl(page, 'native', 'share') }).catch(() => undefined)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 7.5 8l1.1 1.1 2.6-2.6V15h1.6V6.5l2.6 2.6L16.5 8zM5 12v7.5h14V12h-1.6v5.9H6.6V12z" /></svg>
            <span>Share</span>
          </button>
        )}
        {PLATFORMS.map((p) => (
          <a key={p} className="cxl-share-btn" href={shareUrl(p, page)} target="_blank" rel="noopener noreferrer" aria-label={`Share on ${PLATFORM_LABEL[p]} (opens in a new tab)`}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{ICON[p]}</svg>
            <span>{PLATFORM_LABEL[p]}</span>
          </a>
        ))}
        <button type="button" className="cxl-share-btn" onClick={() => void copy()} aria-live="polite">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3.5h10.5V15H18V5H9zM4.5 8h10.5v12.5H4.5zm1.5 1.5V19h7.5V9.5z" /></svg>
          <span>{copied ? 'Link copied' : 'Copy link'}</span>
        </button>
      </div>
    </div>
  );
}
