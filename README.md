# One Unforgettable Journey ❤️

An interactive, cinematic HTML5 Canvas & React tribute celebrating our B.Tech friend circle and SRKR Coding Club family. All **182** unique names are woven into a high-definition typographic portrait with macro zoom-out, feature spotlight tour, scroll scrubbing, and instant friend-name search.

## Tech Stack

- **React 19** + **TypeScript** + **Vite**
- **Tailwind CSS v4**
- **Framer Motion**
- **HTML5 Canvas 2D API** (custom particle & shape-morphing engine)
- **Lucide React** + **Web Audio API** (optional ambient soundscape, off by default)

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start local dev server
npm run dev

# 3. Run unit tests (name deduplication, shape math, animation timeline)
npm test

# 4. Build for production
npm run build

# 5. Preview production build locally
npm run preview
```

## Adding or Removing Names

All names are managed centrally in `src/data/names.ts` inside `RAW_COMBINED_NAMES`.

- Add or remove name strings directly in `RAW_COMBINED_NAMES`.
- `deduplicatePeople()` automatically:
  - Normalizes extra whitespace while preserving original spelling and formatting.
  - Removes case-insensitive duplicates.
  - Generates sequential IDs (`person-001`, `person-002`, ...).
- `buildParticleNamePool()` guarantees every unique person appears in every formation.

## Creating and Sharing a Portrait

- Select **Create portrait** to upload a JPG, PNG, or WebP image and provide names as lines of text or import a TXT, CSV, or XLSX file.
- CSV and XLSX files can include a `Name` or `Full Name` column header; otherwise, each row is treated as a name.
- Select **Share** after creating a portrait to copy or send its link. The link contains a resized image and the names, so no upload service or account is required.
- Anyone with the link can open the same interactive portrait. Keep in mind that the image and names are embedded in the URL.

## Deploying to Vercel

### Option A: Vercel Dashboard (Git)
1. Push this repository to GitHub, GitLab, or Bitbucket.
2. Import the project in [Vercel](https://vercel.com/new).
3. Keep the auto-detected **Vite** preset:
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Click **Deploy**.

### Option B: Vercel CLI
```bash
npm i -g vercel
vercel --prod
```
