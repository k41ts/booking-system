# DESIGN.md — Booking Online

Record of design decisions. Read this before changing the UI.

## Direction

Operate-mode product UI: a booking tool customers finish in under a minute and a dashboard staff use all day. Calm warm-neutral surfaces, one brand colour, no ornament. Marketplace: the platform shell (header, home, /mitra, /akun) uses the marketplace colour from `settings/brand` (Slotku, `#0f766e`). Each business carries its own `primaryColor`; `BusinessProvider` sets `--brand` on a wrapper, so the booking flow, the status page and the dashboard take that business's colour. Nothing may hardcode a business's look.

## Colour

| Token | Value | Use |
| --- | --- | --- |
| `--brand` | from settings (default `#15803d`) | primary actions, selection, focus ring, charts |
| `.bg-brand-soft` | `color-mix(brand 10%, white)` | selected cards, active nav, QR panel |
| `--background` | `#f7f7f5` | page |
| `--foreground` | `#1c1917` (stone-900) | text |
| Surfaces | white cards, `stone-200` borders | |
| Secondary text | `stone-500` minimum (`stone-400` fails 4.5:1 and is not used for text) | |

Status colours are fixed and never reused for anything else: amber = waiting for payment / held, emerald = confirmed, sky = checked in / in progress, stone = done or closed, red = cancelled, refund needed, errors.

Charts are single-series in the brand colour; the heatmap is one hue from 15% to 100% brand. Every chart has the value in text or a table view.

## Type

Geist Sans (UI), Geist Mono only for data: booking codes, VA numbers, voucher codes. Numbers in tables, prices, times and dates use tabular figures. Headings `text-balance`. Scale in practice: page title `text-xl`/`text-2xl` semibold, section `text-sm font-medium`, body `text-sm`, meta `text-xs`. No uppercase eyebrow labels.

## Shape, depth, spacing

Radius: `rounded-lg` controls, `rounded-xl` cards and slot buttons, `rounded-2xl` modals and the payment card. Depth comes from borders; shadows only where something floats (modal, calendar booking block on hover), always with offset and blur. Status is shown by fill + 1px border; no thick coloured side borders. Spacing on Tailwind's 4px scale; cards `p-4`/`p-5`, page gutters `px-4`, `lg:p-6` in the dashboard.

## Icons

`src/components/icons.tsx`: one authored set, 20px grid, 1.75 stroke, round caps. Decorative by default; pass `aria-label` to expose one. No Unicode arrows or emoji as icons.

## Motion

`--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`. Only these moments animate:
- page content `fade-in` 200ms (4px rise),
- modal enter via `@starting-style`: panel 220ms from `translateY(8px) scale(0.98)`, backdrop 180ms,
- button press `scale(0.97)` 150ms,
- hover reveals (opacity) and the branch-card arrow nudge.

All of it sits inside `prefers-reduced-motion: no-preference`. Hover styles rely on Tailwind v4, which gates `hover:` behind `(hover: hover)`.

## Platform details

- Inputs and selects are 16px below `sm` so iOS does not zoom; 14px from `sm` up.
- Viewport: `viewport-fit=cover`, `interactive-widget=resizes-content`, theme colour = page background.
- `::selection`, caret and `accent-color` use the brand; focus ring is a 2px brand outline with 2px offset.
- Skip link "Langsung ke konten" on every page; each page has `<main id="main">`.
- Modals are native `<dialog>` (focus trap, Esc, backdrop click) with `overscroll-behavior: contain`.

## Home (public)

A marketplace, not a landing page. Left-aligned question headline ("Mau main, nyanyi, atau potong rambut hari ini?"), search box + city select (URL params `q`, `kategori`, `kota`), then a horizontal rail of photo category tiles with a count, then the venue grid (3 / 2 / 1 columns). A venue card is a 4:3 photo with the category chip, business name, branch · area · city (deduped), "mulai" price and today's hours with an open-now dot. Open venues sort first. One dark partner band at the end linking to /mitra. No invented stats, no feature cards, no testimonials.

## Photos

Every business, branch, unit and service has a real photo (`imageUrl`). Demo photos come from Pexels' CDN and are resized through `sized()` / `srcSet()` in `src/lib/image.ts`, rendered by `Photo` (plain `<img>`, lazy, `object-cover`). Photos with readable brand logos are excluded. Units are picked from a horizontal rail of photo cards; services show a square thumbnail.

## Components

`src/components/ui.tsx`: `Button` (primary / secondary / ghost / danger, sm / md / lg, loading), `Field`, `Input`, `Select` (full width unless a `w-*` class is given), `Card`, `Badge`, `Alert` (error / info / success / warning, with live-region roles), `Modal`, `Spinner`, `PageLoading`, `ClientOnly`. Use these before writing new markup.

## Wording

Indonesian, casual-polite ("kamu"), task-first. Domain nouns come from `src/lib/vertical.ts` per category (Lapangan / Meja / Unit / Room / Studio / Kapster / Stylist, Paket / Layanan). Anything simulated says so plainly ("Simulasi · tanpa uang sungguhan", WA outbox "tidak benar-benar dikirim").
