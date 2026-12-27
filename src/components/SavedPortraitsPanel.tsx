import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bookmark, Check, Copy, ExternalLink, Music, QrCode, Trash2, X } from 'lucide-react';
import { SavedPortraitRecord } from '../engine/SavedPortraits';
import { copyTextSafely, isLocalhostUrl } from '../engine/PortraitShare';

interface SavedPortraitsPanelProps {
  records: SavedPortraitRecord[];
  activeId: string | null;
  onClose: () => void;
  onOpen: (record: SavedPortraitRecord) => void;
  onShowQr: (record: SavedPortraitRecord) => void;
  onDelete: (id: string) => void;
}

export function SavedPortraitsPanel({
  records,
  activeId,
  onClose,
  onOpen,
  onShowQr,
  onDelete,
}: SavedPortraitsPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState('');

  const handleCopy = async (record: SavedPortraitRecord) => {
    setStatusError('');
    const ok = await copyTextSafely(record.shareUrl);
    if (!ok) {
      setStatusError('Could not copy automatically. Open the portrait and copy its link from the address bar.');
      return;
    }
    setCopiedId(record.id);
    window.setTimeout(() => {
      setCopiedId((current) => (current === record.id ? null : current));
    }, 2200);
  };

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-black/75 p-0 backdrop-blur-md sm:items-center sm:p-5"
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
          aria-labelledby="saved-portraits-title"
          initial={{ opacity: 0, y: 20, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="relative my-auto w-full max-w-2xl overflow-hidden border border-white/12 bg-[#100e10] shadow-[0_30px_100px_rgba(0,0,0,0.65)] sm:rounded-md"
        >
          <div className="flex items-start justify-between border-b border-white/10 px-5 py-4 sm:px-6">
            <div>
              <p className="font-mono text-[10px] tracking-[0.18em] text-amber-200/75">
                SAVED IN THIS BROWSER
              </p>
              <h2
                id="saved-portraits-title"
                className="font-display mt-1 text-2xl font-light text-[#fff8f2] sm:text-3xl"
              >
                Saved portraits & links
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close saved portraits"
              className="flex h-9 w-9 items-center justify-center text-white/65 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="max-h-[60dvh] overflow-y-auto px-5 py-4 sm:px-6">
            {records.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center text-white/50">
                <Bookmark className="h-6 w-6 text-pink-200/50" />
                <p className="text-sm">No saved portraits yet.</p>
                <p className="max-w-sm text-xs text-white/40">
                  Create a portrait or open a shared link and it will be saved here with its share link ready to reuse.
                </p>
              </div>
            ) : (
              <ul className="space-y-3">
                {records.map((record) => {
                  const isActive = record.id === activeId;
                  const isLocal = isLocalhostUrl(record.shareUrl);
                  const sizeKb = Math.max(1, Math.round(record.shareUrl.length / 1024));
                  const dateLabel = new Date(record.createdAt).toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  return (
                    <li
                      key={record.id}
                      className={`flex items-center gap-3 border p-2.5 transition-colors sm:gap-4 sm:p-3 ${
                        isActive
                          ? 'border-amber-200/40 bg-amber-200/[0.06]'
                          : 'border-white/10 bg-black/30 hover:border-white/20'
                      }`}
                    >
                      <img
                        src={record.image}
                        alt={record.title}
                        className="h-14 w-14 shrink-0 rounded-sm border border-white/10 object-cover sm:h-16 sm:w-16"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-medium text-[#fff8f2]">
                            {record.title}
                          </p>
                          {isActive && (
                            <span className="shrink-0 rounded-full bg-amber-200/15 px-2 py-0.5 font-mono text-[9px] tracking-wider text-amber-200 uppercase">
                              Open
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 font-mono text-[10px] text-white/45">
                          {record.people.length} names · {dateLabel} · {sizeKb} KB link
                          {isLocal ? ' · localhost' : ''}
                        </p>
                        {(record.audioName || record.audioUrl || record.hasLocalAudio) && (
                          <p className="mt-0.5 flex items-center gap-1 truncate font-mono text-[10px] text-pink-200/75">
                            <Music className="h-2.5 w-2.5 shrink-0" />
                            <span className="truncate">
                              {record.audioName ?? (record.audioUrl ? 'Custom audio URL' : 'Custom audio')}
                            </span>
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpen(record)}
                          title="Open portrait"
                          aria-label={`Open ${record.title}`}
                          className="flex h-8 w-8 items-center justify-center border border-white/10 text-white/75 transition-colors hover:border-pink-200/45 hover:text-pink-100"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onShowQr(record)}
                          title="Show QR code"
                          aria-label={`Show QR code for ${record.title}`}
                          className="flex h-8 w-8 items-center justify-center border border-white/10 text-white/75 transition-colors hover:border-pink-200/50 hover:text-pink-100"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(record)}
                          title="Copy share link"
                          aria-label={`Copy share link for ${record.title}`}
                          className="flex h-8 w-8 items-center justify-center border border-white/10 text-white/75 transition-colors hover:border-amber-200/50 hover:text-amber-100"
                        >
                          {copiedId === record.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-300" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(record.id)}
                          title="Delete saved portrait"
                          aria-label={`Delete ${record.title}`}
                          className="flex h-8 w-8 items-center justify-center border border-white/10 text-white/55 transition-colors hover:border-rose-300/50 hover:text-rose-200"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="border-t border-white/10 px-5 py-3 text-[11px] text-white/45 sm:px-6">
            {statusError ? (
              <span className="text-rose-200">{statusError}</span>
            ) : (
              <span>
                Links are saved in this browser&apos;s storage. Self-contained links work without a server, though very long links may be truncated by some chat apps.
              </span>
            )}
          </div>
        </motion.section>
      </motion.div>
    </AnimatePresence>
  );
}
