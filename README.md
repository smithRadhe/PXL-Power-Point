# PXL-Power-Point

Precision-first document conversion and presentation workspace. This repository contains the web app, Python processing service, Java Apache POI service, Prisma schema and deployment configuration.

## What is included

- Next.js App Router + TypeScript + Tailwind v4 + Zustand.
- Four-column workspace shell with responsive navigation, tools, controls and preview.
- Auth.js v5 Google provider with Prisma adapter and database sessions.
- PostgreSQL schema for users, OAuth accounts/sessions, assets, projects and store items.
- Authenticated project history, private asset library, settings and PPTX export APIs.
- Selectable Python or Java PowerPoint export engine; both engines accept image slides and basic typography/background styling.
- Python FastAPI presentation exporter (`python-pptx`) and PDF/image conversion helpers.
- Java 17 / Apache POI XSLF presentation generation service.
- GitHub Actions CI and Vercel configuration.

## Important implementation boundaries

Some requested advanced capabilities are implemented in limited form and are explicitly distinguished below. The command assistant uses an optional OpenAI-compatible model with a constrained JSON response and a local fallback. Image enhancement is classical upscaling/sharpening, not generative super-resolution. Object removal uses OpenCV inpainting. The Store is a starter catalog; it does not distribute licensed font files. Full object-level PowerPoint animations are not yet authored.

No converter can guarantee exact editable-object fidelity for every arbitrary PDF-to-DOCX conversion.
PDF-to-image rasterization preserves visual appearance at a selected DPI but rasterizes text/vector content.
JPEG recompression is lossy. The UI and API should disclose these distinctions.

## Requirements

- Node.js 22+
- PostgreSQL 15+
- Python 3.12+
- Java 17 and Maven 3.9+

## Local setup

1. Copy `.env.example` to `.env` and fill the values.
2. Create a Google OAuth client in Google Cloud Console.
   - Authorized JavaScript origin: `http://localhost:3000`
   - Authorized redirect URI: `http://localhost:3000/api/auth/callback/google`
3. Generate a strong Auth secret:
   `openssl rand -base64 32`
4. Install and initialize the web app:
   ```bash
   npm install
   npx prisma generate
   npx prisma migrate dev --name init
   npm run dev
   ```
5. Run Python service:
   ```bash
   cd backend/python
   python -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   export PYTHON_API_TOKEN='same-long-random-value-as-web-env'
   uvicorn app.main:app --reload --port 8000
   ```
6. Start the Python and Java services with `docker compose up --build` (or run them separately). Set `PYTHON_API_URL=http://localhost:8000`, `JAVA_API_URL=http://localhost:8080`, and the matching backend tokens in the web `.env`.

## Google OAuth and multiple accounts

Auth.js stores each Google identity in the `Account` table and links it to a `User`.
The provider uses `prompt=select_account` so Google displays account selection during sign-in.
Do not delete or rename the `Account`, `Session`, or `VerificationToken` Prisma models: they are
required by the Prisma adapter. Multiple Google accounts can be linked to one user only through
an explicit account-linking flow; do not silently merge users by email.

For production, set `AUTH_URL` to the exact deployed origin, configure the matching Google
redirect URI (`https://YOUR_DOMAIN/api/auth/callback/google`), and set `AUTH_SECRET`,
`AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `DATABASE_URL`, and `DIRECT_URL` in Vercel.
Run `npx prisma migrate deploy` as a controlled deployment step before relying on login.

## Neon / pooled PostgreSQL

Use Neon pooled `DATABASE_URL` for serverless runtime and the direct, non-pooled connection
for `DIRECT_URL` migrations. Verify both URLs point to the same Neon project and database.
Do not run schema migrations from every serverless function invocation.

## Vercel deployment

1. Import this repository into Vercel.
2. Set all required environment variables for Production, Preview and Development separately.
3. Ensure your Python service is deployed to a persistent container host; Vercel functions are
   not the place to run LibreOffice or long-running document conversions.
4. Deploy the web app, then run `npx prisma migrate deploy` from a trusted CI/release job.
5. Verify `/api/auth/signin`, Google callback, `/api/projects`, and the backend `/health` endpoints.

`vercel.json` configures the Next.js framework and security headers. It does not deploy the
Python or Java services by itself.

## Data and security checklist before public launch

- Put uploads in private object storage (S3/R2/Supabase Storage) with signed URLs; do not trust
  client-provided file URLs.
- Enforce per-user ownership checks on every asset/project read, update and delete.
- Add malware scanning, account-level storage quotas and direct-to-object-storage upload policies; current routes enforce request-size limits and validate basic file signatures.
- Add rate limits to auth-adjacent and conversion endpoints.
- Keep API tokens and OAuth secrets only in server environment variables.
- Add CSRF/origin controls where custom endpoints need them.
- Add automated tests for malformed PDFs, corrupted images, huge files, Unicode fonts,
  multi-account linking and concurrent saves.
- Add retention/export/delete controls and database backups.


## Extended features in this build

- Private asset upload/list/download/delete with per-user metadata ownership.
- Object storage adapter: S3-compatible storage for production; local disk for development.
- Conversion API: PDF to PNG/JPEG (multi-page output as ZIP), PDF to DOCX visual-page image document,
  DOCX to PDF via LibreOffice, image to PDF and PNG/JPEG conversions.
- Image enhancement using deterministic Lanczos upscaling, contrast and sharpening.
- Mask-based object removal API using OpenCV inpainting.
- Optional OpenAI-compatible command parser using `OPENAI_API_KEY`; without a key a limited local parser is used.
- Authenticated Java and Python source-code generation.
- Slide reordering, 2–40 image serial deck validation, asset reuse, project history and theme settings.

### Backend environment

Set `PYTHON_API_TOKEN` on the Python service and the same value on the Next.js app.
For production storage configure `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT_URL` (if using an S3-compatible
provider), `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY`. The local disk adapter is for development
only because ephemeral containers can lose files. The current Next.js/Vercel proxy caps browser uploads and deck payloads around 4 MB; use direct-to-object-storage signed uploads and a backend-side deck assembly flow before enabling larger decks in production.

For AI commands set `OPENAI_API_KEY`, optionally `OPENAI_BASE_URL` and `OPENAI_MODEL`.
Image enhancement is deterministic classical image processing, not generative super-resolution.
OpenCV inpainting is connected to the frontend brush editor; it is a local-context fill algorithm and is not a generative object-reconstruction model.

### Fidelity and animation limitations

- PDF-to-DOCX output is an image-based visual preservation mode, not editable text reconstruction.
- PDF-to-image rasterization is controlled by DPI; vector/text content becomes pixels.
- JPEG encoding is lossy; PNG encoding is lossless relative to decoded source pixels.
- The Python PPTX engine emits a supported slide-level fade transition. The Java Apache POI engine currently writes slide content, image and style data but does not emit transition XML. Fly/zoom/wipe selections are editor metadata only; per-object entrance/emphasis/exit animations are not emitted.
- Font family names are selectable only when matching font files are bundled and available on the
  machine opening the presentation. Proprietary PXL font binaries are not included in this repository.


## Operational status / production gate

The application source contains implementations for the listed endpoints and UI flows,
but this repository has not passed a full Next.js production build or live deployment test in this environment. Before public launch, the operator must
run the full CI build with dependencies available, provision Google OAuth, PostgreSQL, S3-compatible
storage, and both processing services, and complete live sign-in/upload/conversion tests.

PXL font family names are CSS fallback aliases in this release; licensed `.ttf` font binaries are
not bundled. Store starter items are available from `/api/store`. Advanced object-level PowerPoint
entrance/emphasis/exit animations are not yet generated. The Python engine writes a slide-level fade; Java currently does not write transition XML. AI image generation/retouching is not enabled; classical image enhancement and
mask-based OpenCV inpainting are available. These are deliberately disclosed rather than represented
as completed AI features.

### Verification performed in this workspace

- Python backend regression tests: `10 passed` (including PPTX image embedding, requested colors, invalid image rejection, PDF/image conversion and enhancement).
- Python source compilation: passed.
- TypeScript syntax scan: no TypeScript parser/structural diagnostics found; a full type-check is blocked because npm dependencies are not installed in this environment.
- Java compilation: not verified here because Maven is unavailable.
- Google OAuth, live PostgreSQL migrations, S3 uploads and Vercel deployment require your provider credentials and have not been live-tested.

### Deployment request-size constraints

The current web proxy intentionally limits uploads and presentation payloads to fit within Vercel serverless request constraints. Browser-to-web uploads and deck payloads are limited to about 4 MB total; the image set in a presentation is capped at 2.8 MB. For larger 2–40 image decks, implement presigned direct uploads to private S3/R2 storage and let the processing service assemble slides from authenticated storage keys rather than posting base64 image data through a Vercel function.
