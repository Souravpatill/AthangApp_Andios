# DESIGN.md — Athang Dairy Farm Brand & UI System

## 1. Brand Aesthetic Direction
**Vibe:** Pure, rooted, heritage-modern organic dairy—calm, trustworthy, and effortless to use half-asleep at 6:00 AM or while updating milk quantities at 9:30 PM. It must feel like a refined boutique D2C brand (earthy, warm, high-craft), never a generic template or student project.

## 2. Color Tokens (Locked)
| Semantic Role | Token | Hex | Usage |
| :--- | :--- | :--- | :--- |
| Brand Primary / Ink | `--color-primary` / `--foreground` | `#1B4332` | Deep forest green — primary buttons, headings, active icons, primary text |
| Warm Canvas | `--color-secondary` / `--background` | `#FDFBF7` | Warm cream — app & page background (never pure stark `#FFFFFF` full-bleed) |
| Brand Accent | `--color-accent` | `#BC6C25` | Warm copper/amber — highlights, active subscription badges, secondary CTAs, alerts |
| Elevated Surface | `--card` / `--primary-foreground` | `#FFFFFF` | Crisp white cards, modals, and text on `#1B4332` / `#BC6C25` buttons |
| Muted Surface | `--muted` | `#F1F5F9` | Skeleton loaders, disabled inputs, subtle pill backgrounds |
| Secondary Text | `--muted-foreground` | `#64748B` | Captions, timestamps, helper copy, inactive tabs |
| Hairline Border | `--border` | `#E2E8F0` | Subtle 1px dividers and card outlines |

### Harmonized Status Tokens (Do Not Use Neon Red/Green)
- **Delivered / Active:** `#2D6A4F` (soft forest tint background `#E9F5EE`)
- **Paused / Low Balance:** `#BC6C25` (warm amber tint background `#FDF3E7`)
- **Missed / Error:** `#9B2226` (muted crimson tint background `#FCEAEA`)

## 3. Typography (Desktop vs. Mobile Adaptation)
Our web brand uses `Playfair Display`, `Inter`, and `Great Vibes`. **Desktop editorial styling does NOT translate 1:1 to a mobile utility app—follow these strict platform rules:**

### Brand Wordmark (Both Platforms)
- `.logo-athang`: `Great Vibes` (weight 400). **STRICTLY reserved for the "Athang" wordmark** (splash screen, top brand lockup). NEVER use cursive for screen headers, buttons, prices, or body copy.
- `.logo-dairy`: `Playfair Display` (weight 600, uppercase tracked out) paired below/beside the wordmark.

### Customer Mobile App (`apps/customer` — Expo)
- **UI & Body (`Inter`):** Default for 90% of the app—navigation, buttons, forms, address fields, subscription toggles, and lists.
- **Editorial Accent (`Playfair Display`):** Use sparingly *only* for high-level display titles (e.g., Home greeting *"Good morning, Priya"*, Product Detail title *"Pure A2 Kankrej Milk"*) at `>= 22px` with generous line-height (`1.25`). Never use serif below `18px` or inside dense data cards.
- **Numeric Precision:** Apply `tabular-nums` on all `₹` prices, liter quantities (`500ml`, `1L`), wallet balances, and calendar dates.

### Owner / Ops Web App (`apps/ops` — Next.js)
- **Headings (`h1`–`h3`):** `Playfair Display` on desktop dashboards; switch to `Inter` Semibold on compact mobile-view route checklists for faster 6:00 AM scanning.
- **Tables, Forms & Route Cards:** `Inter` with `tabular-nums`.

## 4. Layout, Spacing & Mobile Ergonomics
- **Spacing Scale:** Strictly stick to `4px` increments (`4, 8, 12, 16, 20, 24, 32`). Generous breathing room (`16px–20px` screen padding).
- **Surfaces Over Heavy Borders:** Let `#FDFBF7` canvas + `#FFFFFF` cards with subtle `1px solid #E2E8F0` borders create hierarchy. Avoid heavy drop shadows; if elevation is needed on floating bars, use a soft, low-opacity warm shadow.
- **Touch Targets:** Minimum `44×44px` on every interactive button, calendar day, and stepper (`-` / `+`) in both apps.
- **Thumb-Zone CTAs:** Place primary actions ("Save Tomorrow's Milk", "Mark Delivered") in a sticky bottom bar on mobile screens.
- **One Primary CTA Per Screen:** Only one filled `#1B4332` button per viewport; secondary actions use outline or ghost styles.
- **6:00 AM Sunlight Readability:** Owner delivery checklist must use high-contrast `#1B4332` text on `#FFFFFF` with large Society/Wing/Flat badges and highlighted delivery notes (e.g., *"Don't ring bell"*).

## 5. Anti-"AI Slop" Banned List
Agents MUST NEVER generate:
- Purple, blue, or neon gradients.
- Glassmorphism / heavy backdrop-blur cards.
- Emojis as UI icons (use `lucide-react` on web and `lucide-react-native` on Expo with consistent `1.75` stroke width).
- Generic marketing filler blocks ("Fast • Fresh • Pure" 3-icon rows) inside functional app screens.
- Nested grey-cards-inside-grey-cards.
- Unstyled default browser/OS alerts—use clean toast notifications or bottom sheets.

## 6. Mandatory UI States
Every screen and interactive component must implement:
1. **Loading:** Shaped skeletons (`#F1F5F9`) matching the final layout (no blank white flashes).
2. **Empty:** Warm, helpful copy + single clear action (e.g., *"No active milk plan yet — Start your daily A2 delivery"*).
3. **Error:** Inline field errors or a non-intrusive retry banner.
4. **Pending Submit:** Disabled button + inline spinner to prevent duplicate orders or double taps.