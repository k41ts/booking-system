# DESIGN.md: Booking Cuy

Record of design decisions. Read this before changing the UI.

## Direction

"Colour chapters" (design-taste-frontend draw, seed 640077232). The idea: **the hour on the clock is how you move through Booking Cuy**. The hero is one day on fast-forward, the search is a sentence ending in an hour, the owner's case is an evening filling up, the closing question is an hour. Every public section is a full-bleed field, close to a screen tall, in one flat colour taken from the surfaces people book. Sections butt together: no gaps, no rules, no card grids.

Redrawn from the dealt sheet, with reasons: the typeface (Archivo instead of Pilcrow Rounded, because condensed heavy figures read as shirt numbers and scoreboards, and it comes from Google Fonts), and the palette (its proportions kept, the colours taken from courts, felt and balls). The hero uses full-screen photographs instead of a flat field.

Each business keeps its own `primaryColor`; `BusinessProvider` sets `--brand`, so the booking page, the status page and the dashboard data take that colour. Nothing may hardcode a business's look.

## Colour

| Token | Value | Use |
| --- | --- | --- |
| `ink` | `#10131a` | text, footer, dashboard rail (`--frame`) |
| `court` | `#1b45d6` | owner scene, primary button, payment page, Booking Cuy's own brand |
| `ball` | `#ffcb1f` | the action on dark or photo, chosen search values, filled hours, active nav item |
| `clay` | `#cf3f2a` | "Kami yang input datanya" on /mitra |
| `felt` | `#0b5a4b` | reserved for billiards |
| category fields | `src/components/home/fields.ts` | category stage, venue row hover |
| stone scale (remapped in `@theme`) | 50 `#f5f6f8` to 900 `#10131a` | neutrals for forms, rows and the dashboard |
| `--brand` | per business | booking page header, selected slot, calendar edges, charts |

Text on a field is full ink or white, never grey. No violet, no glass. The only gradients are the scrim over the hero photos and the heatmap legend.

Calendar cells encode state by form, not only colour: pending = dashed amber, confirmed = white with a 3px inset brand edge, checked in = brand-soft with the edge, completed = grey, conflict = red outline, blocked = hatching.

## Type

Archivo only (variable, `wdth` axis). `.display` is the condensed heavy cut (stretch 70%, weight 800, leading 0.86) for headlines, business names and clock figures; normal width for everything else. Public body text 16 to 20px. The dashboard root has `.dense`: 14px text, 36px controls, 40px page titles. Headlines stay within two lines. No eyebrows, no index numbers, no monospace.

## Shape and space

Corners are square (2px on controls). Flat, no shadows at rest; only menus, tooltips and dialogs float. Public pages share one margin, `.gutter`. Selectable things on public pages are filled blocks, not outlined boxes: grey = available, brand = chosen, struck through = taken. The dashboard keeps ruled tables and one divided KPI strip.

## Home

1. `Hero`: seven hours, seven full-screen photos, wiping upward. The scene changes only after the next photo is decoded, so words never run ahead of the picture. The hour bar is the control; there is a pause button.
2. `CategoryStage`: sticky; scrolling repaints the field and the photo for each of the ten categories.
3. `Marketplace` (`#tempat`): "Mau … di … jam …". URL params `q`, `kategori`, `kota`, `jam`. Picking an hour reads live locks and shows free units per branch for the next time that hour comes round (`useFreeAt`); the link passes `?tanggal=` to the booking page.
4. `FillScene`: an example Friday fills as you scroll. Every figure is summed from `BOOKINGS`, and the caption says it is an example. Also used on /mitra.
5. `Ticket`, `Closing`, `PublicFooter`.

Sign-in, partner login and "Cek booking" use `SplitPage`.

## Icons

`src/components/icons.tsx`: one authored set, 20px grid, 1.75 stroke, round caps. Decorative by default; pass `aria-label` to expose one. No Unicode arrows or emoji as icons.

## Motion

Curves: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`.

- GSAP ScrollTrigger: `useSteps` (category stage, owner scene), the hero's exit, the ticket's swing. Nothing is scroll-jacked; stages are `position: sticky`.
- CSS: hero wipe and drift, rolling digits (`Digits`), `.rise` entrances on a view timeline (static where unsupported), row hover 180ms, press `scale(0.98)`.
- The dashboard stays still apart from modals and the 200ms page fade.

`prefers-reduced-motion`: the hero holds its first scene, and wipes, drift, rolling and rises are off. Scroll stages still change state, without transitions.

## Platform details

- Inputs are 16px on phones so iOS does not zoom.
- Viewport: `viewport-fit=cover`, `interactive-widget=resizes-content`.
- Focus ring is a 2px outline with 2px offset; the search gaps show a 4px ring.
- Skip link "Langsung ke konten" on every page; each page has `<main id="main">`.
- Modals and the phone menu are native `<dialog>`.

## Photos

Every business, branch, unit and service has a real photo (`imageUrl`). Demo photos come from Pexels' CDN and are resized through `sized()` / `srcSet()` in `src/lib/image.ts`, rendered by `Photo`. The footer credits Pexels. Photos with readable brand logos are excluded.

## Components

`src/components/ui.tsx`: `Button` (primary / secondary / ghost / danger, sm / md / lg, loading), `Field`, `Input`, `Select`, `Card`, `Badge`, `Alert`, `Modal`, `Spinner`, `PageLoading`, `ClientOnly`. Use these before writing new markup.

## Wording

Indonesian, casual-polite ("kamu"), task-first. Domain nouns come from `src/lib/vertical.ts` per category. Anything simulated says so plainly ("Simulasi, tanpa uang sungguhan"). No invented customers, quotes or business statistics.
