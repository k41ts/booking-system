# DESIGN.md — Booking Online

Record of design decisions. Read this before changing the UI.

## Direction

SaaS product UI in the "framed sheet" style (design-taste-frontend app draw, seed 877622706): a tinted L-frame (228px sidebar + 48px top bar on `--frame`, no rule between them) holds the content on a white sheet inset 8px right and bottom, radius 16, 1px border, no shadow. Colour goes on data (bookings, status, charts, the "now" line), not on chrome: primary buttons are near-black, the active nav item and selected pills are neutral grey. Each business carries its own `primaryColor`; `BusinessProvider` sets `--brand` on a wrapper, so the booking flow, the status page and the dashboard data take that business's colour. Slotku's own brand is `#1b6c80`. Nothing may hardcode a business's look.

## Colour

| Token | Value | Use |
| --- | --- | --- |
| `--frame` | `#f6f8f9` | sidebar and top bar ground |
| stone scale (remapped in `@theme`) | 50 `#f9fbfc` · 100 `#f1f3f5` · 200 `#e8eaec` (borders) · 300 `#cdced1` (controls) · 500 `#66696c` · 600 `#5d5f60` (muted text) · 900 `#131416` (ink, primary button) | everything neutral |
| `--brand` | per business, default `#1b6c80` | selection inside data, booking edges, now line, charts |
| `.bg-brand-soft` | `color-mix(brand 10%, white)` | checked-in bookings, selected unit/service |
| positive | `#1e7b4f` text · pill `#dcfae5`/`#04250e` | open now, discounts, confirmed |
| negative | `#c4242a` · pill `#ffedea`/`#831c1e` | cancelled, refund, full |
| warning | pill `#fffbeb`/`#92400e`; held slot dashed `#d9a441` on `#fffdf5` | waiting for payment |
| neutral pill | `#ebedee`/`#353736` | done, source, weekly series |

Calendar cells encode state by form, not only colour: pending = dashed amber, confirmed = white with a 3px inset brand edge, checked in = brand-soft with the edge, completed = grey, conflict = red outline, blocked = hatching. Charts are single-series in the brand colour; the heatmap is one hue (its legend is the only gradient). No violet, no gradients, no glass.

## Type

IBM Plex Sans 400/500/600 (UI), IBM Plex Mono only for booking codes, VA numbers and voucher codes. Body 14px/20px. Page title 22px semibold (public hero 34–44px, booking page 28px), section 16px semibold, KPI 24–28px medium, small 12px. Tabular figures on every number. No eyebrows, no index numbers.

## Shape, depth, spacing

Radius: controls 6px (`rounded-md`), cards and photos 8px (`rounded-lg`), modals 12px, the dashboard sheet 16px. Flat surfaces, no shadows at rest; only menus, tooltips and dialogs float. KPIs sit in one bordered strip split by dividers, never as separate cards with icons. Tables are rules and alignment: grey 12px headers, right-aligned tabular numbers. Gaps and padding 24px in the dashboard; controls 32–36px high.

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

A marketplace, not a landing page. Hero on a 12-column grid: headline "Cari jam kosong, langsung booking." with a subline from real counts and one integrated search bar (query + city + "Cari"; URL params `q`, `kategori`, `kota`), beside a 2x2 photo mosaic of categories with captions under the photos (hidden on phones). Then an underline tab row of categories with counts, a results line, and the venue grid (3 / 2 / 1). A venue card is a 3:2 photo, business name, branch · area · city (deduped), "mulai" price per unit, and a meta line with the category and today's hours with an open-now dot. One dark partner band links to /mitra. `PublicFooter` closes every public page. /mitra shows a real calendar fragment (`data-ui`) instead of stock pictures.

## Photos

Every business, branch, unit and service has a real photo (`imageUrl`). Demo photos come from Pexels' CDN and are resized through `sized()` / `srcSet()` in `src/lib/image.ts`, rendered by `Photo` (plain `<img>`, lazy, `object-cover`). Photos with readable brand logos are excluded. Units are picked from a horizontal rail of photo cards; services show a square thumbnail.

## Components

`src/components/ui.tsx`: `Button` (primary / secondary / ghost / danger, sm / md / lg, loading), `Field`, `Input`, `Select` (full width unless a `w-*` class is given), `Card`, `Badge`, `Alert` (error / info / success / warning, with live-region roles), `Modal`, `Spinner`, `PageLoading`, `ClientOnly`. Use these before writing new markup.

## Wording

Indonesian, casual-polite ("kamu"), task-first. Domain nouns come from `src/lib/vertical.ts` per category (Lapangan / Meja / Unit / Room / Studio / Kapster / Stylist, Paket / Layanan). Anything simulated says so plainly ("Simulasi · tanpa uang sungguhan", WA outbox "tidak benar-benar dikirim").
