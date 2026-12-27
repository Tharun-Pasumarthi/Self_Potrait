import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import QRCode from 'qrcode';
import { AlertCircle, Check, Copy, Download, QrCode, X } from 'lucide-react';
import { copyTextSafely, isLocalhostUrl } from '../engine/PortraitShare';

interface QrCodeModalProps {
  title: string;
  url: string;
  onClose: () => void;
}

const MAX_QR_BYTES = 2600;

export function QrCodeModal({ title, url, onClose }: QrCodeModalProps) {
  const byteLength = new TextEncoder().encode(url).length;
  const isTooLarge = byteLength > MAX_QR_BYTES;
  const [useHomeFallback, setUseHomeFallback] = useState(isTooLarge);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrError, setQrError] = useState('');
  const [copied, setCopied] = useState(false);

  const originUrl = (() => {
    try {
      const parsed = new URL(url);
      return `${parsed.origin}${parsed.pathname}`;
    } catch {
      return window.location.origin;
    }
  })();

  const targetUrl = useHomeFallback ? originUrl : url;
  const isLocal = isLocalhostUrl(targetUrl);

  useEffect(() => {
    let active = true;
    setQrError('');
    setQrDataUrl('');

    if (!useHomeFallback && isTooLarge) {
      return;
    }

    QRCode.toDataURL(targetUrl, {
      errorCorrectionLevel: useHomeFallback ? 'M' : 'L',
      margin: 2,
      width: 520,
      color: {
        dark: '#0f0c10',
        light: '#fff8f2',
      },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) {
          setQrError('This link could not be encoded into a QR code.');
        }
      });

    return () => {
      active = false;
    };
  }, [isTooLarge, targetUrl, useHomeFallback]);

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'portrait';
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `${slug}-qr.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyLink = async () => {
    const ok = await copyTextSafely(url);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <motion.section
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-modal-title"
          initial={{ opacity: 0, y: 16, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.22 }}
          className="w-full max-w-sm overflow-hidden border border-white/15 bg-[#110e12] shadow-[0_30px_90px_rgba(0,0,0,0.75)] sm:rounded-md"
        >
          <div className="flex items-start justify-between border-b border-white/10 px-5 py-4">
            <div className="min-w-0 pr-3">
              <p className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.16em] text-amber-200/75 uppercase">
                <QrCode className="h-3 w-3" /> QR Code
              </p>
              <h3
                id="qr-modal-title"
                className="mt-1 truncate text-base font-medium text-[#fff8f2]"
              >
                {title}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close QR code"
              className="flex h-8 w-8 shrink-0 items-center justify-center text-white/60 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-col items-center gap-4 px-5 py-5 text-center">
            {isTooLarge && (
              <div className="flex w-full items-start gap-2 rounded border border-amber-200/25 bg-amber-200/[0.06] px-3 py-2.5 text-left text-[11px] leading-relaxed text-amber-100/90">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-200" />
                <div>
                  <p>
                    This portrait link is <strong>{Math.round(byteLength / 1024)} KB</strong> — too large for a single QR code (max ~2.6 KB without a backend).
                  </p>
                  <button
                    type="button"
                    onClick={() => setUseHomeFallback((prev) => !prev)}
                    className="mt-1 underline decoration-amber-200/40 underline-offset-2 hover:text-white"
                  >
                    {useHomeFallback
                      ? 'Showing QR for app homepage instead'
                      : 'Switch to app homepage QR'}
                  </button>
                </div>
              </div>
            )}

            {qrDataUrl ? (
              <div className="rounded-md border border-white/15 bg-[#fff8f2] p-3 shadow-inner">
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${title}`}
                  className="h-56 w-56 object-contain"
                />
              </div>
            ) : qrError ? (
              <p className="py-8 text-xs text-rose-200">{qrError}</p>
            ) : (
              <div className="flex h-56 w-56 items-center justify-center rounded-md border border-white/10 bg-black/30 font-mono text-[10px] text-white/40">
                Generating QR...
              </div>
            )}

            <p className="max-w-xs text-[11px] text-white/50">
              {useHomeFallback
                ? 'Scans to the app homepage. Deploy with a backend to encode unique short portrait links directly in a QR code.'
                : 'Scan with any phone camera to open this portrait directly.'}
              {isLocal ? ' (Note: localhost works only on this computer.)' : ''}
            </p>

            <div className="flex w-full items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadQr}
                disabled={!qrDataUrl}
                className="inline-flex h-10 flex-1 items-center justify-center gap-2 bg-[#f0c98b] px-4 text-[11px] font-semibold tracking-[0.1em] text-[#17100c] uppercase transition-colors hover:bg-[#ffdda5] disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                Save QR
              </button>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="inline-flex h-10 items-center justify-center gap-1.5 border border-white/15 bg-black/40 px-3.5 text-[11px] text-white/80 transition-colors hover:border-pink-200/50 hover:text-pink-100"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
          </div>
        </motion.section>
      </motion.div>
    </AnimatePresence>
  );
}
