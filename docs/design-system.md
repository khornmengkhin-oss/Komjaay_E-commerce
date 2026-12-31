# Komjaay interface system

The interface is designed for a Phnom Penh neighborhood drinks shop serving individual and business customers. The same visual language carries across shopping, account, checkout, order tracking, and administration, while each page gets a layout suited to its task.

## Design direction

Three directions were explored before the first implementation:

1. **Contemporary neighborhood market** — open white space, a deep river green, warm clay accents, and grounded shop photography. Package price and stock stay easy to compare.
2. **Punchy bottle shop** — deep wine red, bright crimson actions, pale blush surfaces, and high contrast. This is the current direction, based on the supplied reference and the request for a red-based interface.
3. **Modern convenience storefront** — dark blue with citrus accents and compact utility styling. It reads clearly, but feels more like a generic ordering tool than a local shop.

The red bottle-shop direction now carries through shopping, account, checkout, order tracking, and administration. White space and fine dividers keep prices and business data easy to scan, while red navigation and primary actions make the shop identity clear. The welcome hero uses the supplied Roselle Love bottle photograph.

## Foundations

### Color

| Token | Value | Use |
| --- | --- | --- |
| Ink | #2a1013 | Main text and headings |
| Muted | #655256 | Supporting text |
| Subtle | #78666a | Secondary metadata |
| Brand | #97131b | Links, navigation, selected states |
| Brand deep | #650c12 | Focused skip link and deep brand surfaces |
| Brand soft | #f8e8ea | Light selected and supporting surfaces |
| Accent | #ae101e | Primary shopping actions |
| Accent hover | #870d17 | Hover and active action state |
| Line | #e5d6d8 | Separators and field borders |
| Surface soft | #fbf5f5 | Secondary panels and form group backgrounds |
| Success | #176a45 | Confirmed or available state |
| Warning | #805b17 | Pending or attention state |
| Danger | #971b24 | Errors and cancellation actions |

Color is paired with text and shape labels so status is not communicated by color alone.

### Logo

The horizontal lockup pairs the Komjaay wordmark with a crimson Khmer-inspired mark: a stepped spire over lotus petals, with a drink drop at its center. Keep the mark at the wordmark’s visual height with a small, even gap. The mark is decorative when the lockup is inside the home link; the link keeps the accessible name “Komjaay home.”

### Type

Use the native system UI stack. It loads without a remote font request and stays familiar across platforms. Headings use a compact line height and very light negative tracking (about -0.015em); the wordmark uses -0.02em. Body text uses a 1.55 line height. Numeric prices and stock counts use tabular numerals where shown.

- Page title: responsive sizing, typically 2.35–4.25rem.
- Section title: 1.7–2.65rem, depending on viewport.
- Card title: 1.05–1.25rem.
- Body: 1rem.
- Labels and metadata: 0.75–0.86rem with medium or semibold weight.

### Layout and spacing

- Main storefront width: 1280px maximum with 24px side gutters, reduced to 16px on narrow screens.
- Admin work area: 1320px maximum.
- Use 8px increments for controls and compact gaps; section spacing is typically 20–42px.
- Panels use 1px borders and 5–13px corner radii. Shadows are limited to small elevation cues.
- Desktop layouts use two-column hero and work areas where comparison is useful. Below tablet width, the layout stacks and filters become full width.

### Controls and feedback

- Links and controls have at least 42–46px target height.
- Focused controls get a visible 3px crimson outline with offset.
- Fields retain explicit labels, clear borders, and visible focus state.
- Primary shopping actions use crimson; admin actions share the primary action token. Destructive actions use the danger palette.
- Loading, empty, success, and error states use text plus a restrained surface treatment.
- Motion is limited to short hover/focus transitions. Reduced-motion preferences disable transitions and animations.

## Page patterns

- **Catalog:** one photographic hero, a compact search/filter row, and product cards that keep each package size, price, availability, and add action together.
- **Cart and checkout:** clear line items and totals, with fulfillment choice and delivery information separated into labelled groups.
- **Orders:** status is visible near the order identity; details and next actions stay together on each order.
- **Authentication and business application:** shared account layout and form field styles, with validation and application feedback kept in context.
- **Admin:** a single shared section navigation, concise page heading, lightweight metric summaries, and focused panels. Catalog management uses a table that becomes stacked labelled rows on small screens. Orders and applications use readable stacked records.

## Imagery and data

The red still-life and generic package illustrations are locally stored and unbranded. Product names, descriptions, category, package labels, prices, availability, and stock continue to come from the existing API. The current API does not expose per-product image URLs, so transparent illustrations act as visual stand-ins: Cola uses the red can, water-related records use the bottle, and other drinks use the silver can. They are decorative and have empty alternative text; the product name and package details remain the accessible source of identity.

Do not add product facts or replace API data with values from the visual references. Use the [image notes](../frontend/public/images/README.md) when adding future assets.

## Screenshot references

- [Before redesign: storefront](design/komjaay-before-storefront.png)
- [After redesign: desktop storefront](design/komjaay-storefront-desktop.png)
- [After redesign: mobile storefront](design/komjaay-storefront-mobile.png)
- [After redesign: mobile catalog administration](design/komjaay-admin-catalog-mobile.png)
- [After redesign: mobile order administration](design/komjaay-admin-orders-mobile.png)

## Accessibility and responsive checks

- Preserve semantic headings, landmarks, labelled controls, and live status/error announcements.
- Keep keyboard focus visible and provide the skip-to-content link in the shared shell.
- Avoid horizontal page overflow; scroll only genuinely tabular content where needed.
- At narrow widths, stack multi-column forms and details, keep navigation reachable, and maintain comfortable control targets.
- Test at approximately 1440px desktop, 768px tablet, and 390px mobile widths.
