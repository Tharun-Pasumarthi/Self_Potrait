import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ImagePlus, LoaderCircle, Upload, Users, X } from 'lucide-react';
import { deduplicatePeople, Person } from '../data/names';

interface PortraitCreatorProps {
  onClose: () => void;
  onCreate: (people: Person[], image: string) => void;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read image.'));
    reader.onerror = () => reject(new Error('Could not read image.'));
    reader.readAsDataURL(file);
  });
}

async function prepareImage(file: File): Promise<string> {
  const source = await readAsDataUrl(file);
  const image = new Image();
  image.src = source;
  await image.decode();

  const scale = Math.min(1, 560 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Image processing is unavailable in this browser.');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', 0.78);
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index++;
      } else {
        quoted = !quoted;
      }
    } else if (character === ',' && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index++;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += character;
    }
  }

  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function getNamesFromRows(rows: string[][]): string[] {
  if (rows.length === 0) return [];
  const firstRow = rows[0].map((cell) => cell.trim());
  const nameColumn = firstRow.findIndex((cell) => /^(full\s*name|name|names)$/i.test(cell));
  const dataRows = nameColumn >= 0 ? rows.slice(1) : rows;

  return dataRows
    .map((row) => nameColumn >= 0 ? row[nameColumn] ?? '' : row.filter(Boolean).join(' '))
    .map((name) => name.trim())
    .filter(Boolean);
}

async function readNamesFile(file: File): Promise<string[]> {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'txt') {
    return (await file.text()).split(/\r?\n/).map((name) => name.trim()).filter(Boolean);
  }
  if (extension === 'csv') return getNamesFromRows(parseCsv(await file.text()));
  if (extension !== 'xlsx') throw new Error('Unsupported names file.');

  const { strFromU8, unzipSync } = await import('fflate');
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const readXml = (path: string): Document | null => {
    const content = archive[path];
    if (!content) return null;
    const document = new DOMParser().parseFromString(strFromU8(content), 'application/xml');
    if (document.getElementsByTagName('parsererror').length > 0) {
      throw new Error('Invalid spreadsheet XML.');
    }
    return document;
  };
  const workbook = readXml('xl/workbook.xml');
  const relationships = readXml('xl/_rels/workbook.xml.rels');
  const firstSheet = workbook?.getElementsByTagNameNS('*', 'sheet')[0];
  const relationshipId = firstSheet?.getAttribute('r:id');
  const relationship = Array.from(relationships?.getElementsByTagNameNS('*', 'Relationship') ?? [])
    .find((item) => item.getAttribute('Id') === relationshipId);
  const target = relationship?.getAttribute('Target');
  if (!target || target.startsWith('http:') || target.startsWith('https:')) {
    throw new Error('The spreadsheet has no readable first worksheet.');
  }

  const sheetPath = target.startsWith('/')
    ? target.slice(1)
    : target.split('/').reduce<string[]>((parts, segment) => {
      if (segment === '..') parts.pop();
      else if (segment !== '.') parts.push(segment);
      return parts;
    }, ['xl']).join('/');
  const worksheet = readXml(sheetPath);
  if (!worksheet) return [];

  const sharedStrings = readXml('xl/sharedStrings.xml');
  const strings = Array.from(sharedStrings?.getElementsByTagNameNS('*', 'si') ?? [])
    .map((item) => item.textContent ?? '');
  const rows = Array.from(worksheet.getElementsByTagNameNS('*', 'row')).map((row) => {
    const values: string[] = [];
    Array.from(row.getElementsByTagNameNS('*', 'c')).forEach((cell, index) => {
      const reference = cell.getAttribute('r')?.match(/[A-Z]+/i)?.[0].toUpperCase();
      const column = reference
        ? [...reference].reduce((number, character) => number * 26 + character.charCodeAt(0) - 64, 0)
        : index + 1;
      const type = cell.getAttribute('t');
      const value = type === 'inlineStr'
        ? cell.getElementsByTagNameNS('*', 'is')[0]?.textContent ?? ''
        : cell.getElementsByTagNameNS('*', 'v')[0]?.textContent ?? '';
      values[column - 1] = type === 's' ? strings[Number(value)] ?? '' : value;
    });
    return values;
  });
  return getNamesFromRows(rows);
}

export function PortraitCreator({ onClose, onCreate }: PortraitCreatorProps) {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const namesInputRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState('');
  const [imageName, setImageName] = useState('');
  const [namesText, setNamesText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleImage = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Choose an image file to continue.');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError('Choose an image smaller than 12 MB.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      setImage(await prepareImage(file));
      setImageName(file.name);
    } catch {
      setError('That image could not be opened. Try a JPG, PNG, or WebP file.');
    } finally {
      setBusy(false);
    }
  };

  const handleNamesFile = async (file?: File) => {
    if (!file) return;
    setError('');
    try {
      const names = await readNamesFile(file);
      if (names.length === 0) {
        setError('No names were found in that file.');
        return;
      }
      setNamesText(names.join('\n'));
    } catch {
      setError('That file could not be read. Use a TXT, CSV, or XLSX file.');
    }
  };

  const handleCreate = () => {
    const people = deduplicatePeople(namesText.split(/\r?\n/));
    if (!image) {
      setError('Add a portrait image first.');
      return;
    }
    if (people.length === 0) {
      setError('Add at least one name.');
      return;
    }
    onCreate(people, image);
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
          aria-labelledby="portrait-creator-title"
          initial={{ opacity: 0, y: 24, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="relative my-auto w-full max-w-4xl overflow-hidden border border-white/12 bg-[#100e10] shadow-[0_30px_100px_rgba(0,0,0,0.65)] sm:rounded-md"
        >
          <div className="flex items-start justify-between border-b border-white/10 px-5 py-4 sm:px-7 sm:py-5">
            <div>
              <p className="font-mono text-[10px] tracking-[0.18em] text-pink-200/70">A PORTRAIT OF YOUR PEOPLE</p>
              <h2 id="portrait-creator-title" className="font-display mt-1 text-3xl font-light text-[#fff8f2] sm:text-4xl">
                Make it yours
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close portrait creator"
              className="flex h-9 w-9 items-center justify-center text-white/65 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-6 px-5 py-5 sm:grid-cols-[0.9fr_1.1fr] sm:gap-8 sm:px-7 sm:py-7">
            <div>
              <div className="mb-2 flex items-center gap-2 text-[11px] font-medium tracking-[0.12em] text-white/75 uppercase">
                <ImagePlus className="h-3.5 w-3.5 text-pink-200" /> Portrait image
              </div>
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="group relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden border border-dashed border-white/20 bg-[radial-gradient(ellipse_at_center,rgba(174,76,105,0.13),rgba(10,9,10,0.95)_70%)] text-center transition-colors hover:border-pink-200/55 focus-visible:outline focus-visible:outline-2 focus-visible:outline-pink-200"
              >
                {image ? (
                  <img src={image} alt="Selected portrait preview" className="h-full w-full object-contain p-3" />
                ) : (
                  <span className="flex flex-col items-center gap-3 px-5 text-white/55">
                    <Upload className="h-6 w-6 text-pink-200/80" />
                    <span className="text-sm">Choose an image</span>
                    <span className="font-mono text-[10px] tracking-wide">JPG · PNG · WEBP</span>
                  </span>
                )}
                {image && <span className="absolute inset-x-0 bottom-0 truncate bg-black/65 px-3 py-2 text-left text-xs text-white/80">{imageName}</span>}
              </button>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(event) => void handleImage(event.target.files?.[0])}
              />
              {image && (
                <button type="button" onClick={() => imageInputRef.current?.click()} className="mt-2 text-xs text-pink-200/80 underline decoration-white/20 underline-offset-4 hover:text-pink-100">
                  Replace image
                </button>
              )}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <label htmlFor="portrait-names" className="flex items-center gap-2 text-[11px] font-medium tracking-[0.12em] text-white/75 uppercase">
                  <Users className="h-3.5 w-3.5 text-amber-200" /> Names
                </label>
                <button
                  type="button"
                  onClick={() => namesInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 text-xs text-amber-100/80 transition-colors hover:text-amber-50"
                >
                  <Upload className="h-3.5 w-3.5" /> Import file
                </button>
                <input
                  ref={namesInputRef}
                  type="file"
                  accept=".txt,.csv,.xlsx,text/plain,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="sr-only"
                  onChange={(event) => void handleNamesFile(event.target.files?.[0])}
                />
              </div>
              <textarea
                id="portrait-names"
                value={namesText}
                onChange={(event) => setNamesText(event.target.value)}
                placeholder={'Ada Lovelace\nGrace Hopper\nKatherine Johnson'}
                spellCheck={false}
                className="h-[220px] w-full resize-y border border-white/12 bg-black/30 px-3 py-3 font-mono text-sm leading-6 text-white/90 outline-none placeholder:text-white/25 focus:border-pink-200/55 sm:h-[260px]"
              />
              <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-white/40">
                <span>TXT · CSV · XLSX</span>
                <span>{deduplicatePeople(namesText.split(/\r?\n/)).length} unique names</span>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-white/10 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <div aria-live="polite" className="min-h-5 text-xs text-rose-200/90">{error}</div>
            <button
              type="button"
              onClick={handleCreate}
              disabled={busy}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 bg-[#f0c98b] px-5 text-xs font-semibold tracking-[0.12em] text-[#17100c] transition-colors hover:bg-[#ffdda5] disabled:cursor-wait disabled:opacity-70"
            >
              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
              Create portrait
            </button>
          </div>
        </motion.section>
      </motion.div>
    </AnimatePresence>
  );
}