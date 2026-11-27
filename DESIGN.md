---
name: Conversion Delivery Control
description: Minimalist B2B SEO delivery operations and client approval system aligned with Conversion's brand language.
colors:
  primary: "#1649ff"
  primary-hover: "#123ce0"
  primary-tint: "#eef2ff"
  primary-border: "#cdd9ff"
  shell-obsidian: "#0e0e10"
  shell-surface: "#17181c"
  shell-border: "#24262d"
  canvas-ice: "#f6f8f9"
  surface-pure: "#ffffff"
  surface-subtle: "#f9fafb"
  border-hairline: "#e5e8ec"
  border-strong: "#cfd5de"
  ink-strong: "#23292e"
  ink-body: "#404555"
  ink-muted: "#687082"
  ink-subtle: "#8b93a4"
  signal-danger: "#dc2626"
  signal-warning: "#d97706"
  signal-success: "#059669"
typography:
  display:
    fontFamily: "Plus Jakarta Sans"
    fontSize: "24px"
    lineHeight: "32px"
    fontWeight: 600
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Plus Jakarta Sans"
    fontSize: "18px"
    lineHeight: "25px"
    fontWeight: 600
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Plus Jakarta Sans"
    fontSize: "14px"
    lineHeight: "20px"
    fontWeight: 600
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter"
    fontSize: "13px"
    lineHeight: "20px"
    fontWeight: 400
  label:
    fontFamily: "Inter"
    fontSize: "12px"
    lineHeight: "16px"
    fontWeight: 500
  mono:
    fontFamily: "ui-monospace"
    fontSize: "12px"
    lineHeight: "16px"
    fontWeight: 400
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "12px"
  pill: "9999px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "16px"
  lg: "20px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface-pure}"
    rounded: "{rounded.md}"
    padding: "8px 14px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.surface-pure}"
    textColor: "{colors.ink-body}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  card-surface:
    backgroundColor: "{colors.surface-pure}"
    textColor: "{colors.ink-body}"
    rounded: "{rounded.lg}"
    padding: "20px"
  nav-rail-active:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface-pure}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
---

# Design System: Conversion Delivery Control

## Overview

**Creative North Star: "The Quiet Control Desk"**

Conversion Delivery Control adapts Conversion's public brand identity (`conversion.com.br`) into a high-focus operational workspace for SEO squads and enterprise clients. An obsidian navigation rail grounds the brand while a bright, low-noise content canvas keeps long operational tables, Kanban columns, and approval timelines effortless to scan.

Rather than decorating every row with competing colored pills, the interface stays monochromatic at rest and reserves saturated color strictly for primary actions and genuine SLA or workflow exceptions. Progressive disclosure replaces stacked administrative forms with a single contextual next-step panel and a slide-over inspector that preserves list context.

**Key Characteristics:**
- High-contrast brand framing pairing an obsidian navigation shell with an ice-gray and pure-white work canvas.
- Geometric executive headings in Plus Jakarta Sans paired with tabular Inter numerals for dense operational data.
- Exception-only semantic signaling where overdue, blocked, and unassigned items stand out immediately against quiet neutral rows.
- Slide-over inspection, keyboard command palette (`⌘K`), and a separated floating evaluation capsule that keeps demo scaffolding out of product chrome.

## Colors

The palette pairs Conversion's signature electric blue and obsidian chrome with cool slate neutrals calibrated for sustained daytime reading.

### Primary
- **Conversion Electric Blue** (`{colors.primary}`): Reserved for the primary page CTA, active navigation item, active step indicator, text selection, and keyboard focus rings.
- **Conversion Blue Deep** (`{colors.primary-hover}`): Hover state for primary blue controls.
- **Electric Ice Tint** (`{colors.primary-tint}`): Selected row highlight, active pulse segment, and subtle active-decision fill paired with `{colors.primary-border}`.

### Secondary
- **Brand Obsidian** (`{colors.shell-obsidian}`): Left navigation rail, split-screen login showcase, bulk-selection action bar, and floating evaluation capsule.
- **Obsidian Surface** (`{colors.shell-surface}`): Quick-search trigger and inactive controls inside dark surfaces, bounded by `{colors.shell-border}`.

### Tertiary
- **SLA Danger Red** (`{colors.signal-danger}`): Open overdue deliveries and unassigned active demands requiring immediate reassignment.
- **Revision Amber** (`{colors.signal-warning}`): Client change requests, historical late completions, and legacy spreadsheet audit warnings.
- **Approved Emerald** (`{colors.signal-success}`): Completed approval stages and on-time delivery confirmations.

### Neutral
- **Ice Canvas** (`{colors.canvas-ice}`): Base application background behind white containers.
- **Pure Surface** (`{colors.surface-pure}`): Tables, Kanban cards, BI panels, modals, and slide-over inspector, separated by `{colors.border-hairline}` and hover-accented with `{colors.surface-subtle}` and `{colors.border-strong}`.
- **Cool Charcoal** (`{colors.ink-strong}`): Headings, delivery titles, KPI numerals, and active labels.
- **Slate Body** (`{colors.ink-body}`): Default table text, form inputs, and timeline comments, supported by `{colors.ink-muted}` for secondary metadata and `{colors.ink-subtle}` for placeholders and timestamps.

### Named Rules
**The One Voice Rule.** Conversion Electric Blue appears on at most one primary CTA per viewport plus active selection states; secondary controls remain neutral white or dark charcoal.

**The Exception-Only Color Rule.** Table rows and Kanban cards use 6px status dots and neutral text at rest; full text color shifts to red or amber only when a deadline is breached, changes are requested, or an active owner is missing.

## Typography

**Display Font:** Plus Jakarta Sans (with Inter and system sans-serif fallbacks)
**Body Font:** Inter (with system sans-serif fallbacks)
**Label/Mono Font:** System UI Monospace (`ui-monospace`, `SFMono-Regular`, `monospace`)

**Character:** Plus Jakarta Sans lends Conversion's crisp geometric authority to page titles and headline KPIs, while Inter with `cv02`/`cv03`/`cv04`/`cv11` and `tabular-nums` keeps dates, SLA counters, and dense tables vertically aligned.

### Hierarchy
- **Display** (600, 24px, 32px line-height, -0.02em tracking): Page titles and primary KPI numerals in the pulse strip and BI cards.
- **Headline** (600, 18px, 25px line-height, -0.02em tracking): Drawer delivery titles and modal headers.
- **Title** (600, 14px, 20px line-height, -0.01em tracking): Section headers inside BI panels, action queues, and contextual decision cards.
- **Body** (400–500, 13px, 20px line-height): Table cells, timeline descriptions, and operational copy.
- **Label** (500, 12px, 16px line-height): Filter controls, buttons, column headers, and secondary metadata.
- **Mono** (400, 12px, 16px line-height): Delivery identifiers (`#986`, `#N-12`) and keyboard shortcut hints (`⌘K`, `ESC`).

### Named Rules
**The Tabular Alignment Rule.** Every date, SLA day delta, count badge, percentage, and delivery code renders with `font-variant-numeric: tabular-nums`.

**The Self-Standing Heading Rule.** Headings never carry decorative uppercase eyebrow kickers above them; hierarchy comes from scale, weight, and spacing.

## Layout

Desktop screens (`1024px` and above) use a fixed `236px` obsidian left navigation rail paired with a fluid main workspace capped at `1380px` (`24px`–`32px` horizontal padding). Below `1024px`, the rail collapses into a sticky `52px` top header with a slide-over navigation sheet.

Operational and analytical jobs live in three dedicated views rather than a single vertical wall:
1. **Entregas**: 5-segment horizontal pulse strip (`1px` hairline grid), single-bar filter and view toolbar, and either the sortable data table or horizontal `276px`-column Kanban board.
2. **Fila de Ação**: Grouped triage lists showing only items awaiting immediate human action.
3. **Indicadores & BI**: 4-column executive metric strip above a 12-column analytical grid (`7 + 5` and `5 + 7` splits).

Inspecting a delivery opens a `580px` right-hand slide-over drawer over the active workspace so filters and scroll position remain intact, while `/deliveries/[id]` provides a centered `768px` standalone view.

## Elevation & Depth

At rest, the workspace is completely flat and relies on tonal contrast (`#FFFFFF` surfaces over `#F6F8F9` canvas with `1px` `#E5E8EC` hairlines) instead of drop shadows. Elevation is reserved strictly for floating layers that sit above the document flow: the slide-over inspector (`-16px 0 40px rgba(14, 14, 16, 0.12)`), command palette and modals (`0 20px 50px rgba(14, 14, 16, 0.22)`), and the floating evaluation capsule (`0 8px 24px rgba(14, 14, 16, 0.18)`).

### Named Rules
**The Flat-At-Rest Rule.** Cards, KPI strips, buttons, and table containers carry zero `box-shadow` at rest; depth appears only on overlays, drawers, and popovers.

## Shapes

Corners follow Conversion's tight, architectural geometry:
- Small interactive badges, keyboard hints, and segmented toggles use `6px` (`{rounded.sm}`).
- Buttons, inputs, selects, sidebar items, and Kanban cards use `8px` (`{rounded.md}`).
- Primary data containers, pulse strips, and BI panels use `10px` (`{rounded.lg}`).
- Modals and the expanded evaluation capsule use `12px` (`{rounded.xl}`).
- Full pills (`{rounded.pill}`) are restricted to status dots, user avatar circles, counter badges, and the collapsed evaluation capsule.

## Components

### Buttons
- **Shape:** Tightly rounded (`8px` radius) with tactile press feedback (`transform: scale(0.98)` over `140ms cubic-bezier(0.23, 1, 0.32, 1)`).
- **Primary:** `{colors.primary}` background with white semibold text (`12px`), shifting to `{colors.primary-hover}` on hover.
- **Secondary / Outline:** `{colors.surface-pure}` background with `1px` `{colors.border-hairline}` stroke and `{colors.ink-body}` text, shifting to `{colors.surface-subtle}` on hover.

### Chips
- **Style:** Used sparingly as compact stage indicators combining a `6px`–`8px` colored dot with plain `{colors.ink-strong}` text, plus thin 2-bar approval progress ticks underneath (`emerald` for approved, `amber` for changes requested, `slate` for pending).

### Cards / Containers
- **Corner Style:** `10px` radius.
- **Background:** `{colors.surface-pure}` over `{colors.canvas-ice}` canvas, or `1px` `{colors.border-hairline}` gap grids for multi-metric strips.
- **Shadow Strategy:** None at rest; `1px` hairline border only.
- **Internal Padding:** `16px`–`20px`.

### Inputs / Fields
- **Style:** `34px`–`36px` height, `1px` `{colors.border-hairline}` stroke on `{colors.surface-pure}`, `8px` radius, `12px` text.
- **Focus:** Border shifts to `{colors.primary}`; keyboard focus uses a `2px` `{colors.primary}` outline with `2px` offset.

### Navigation
- **Style:** `236px` obsidian rail (`{colors.shell-obsidian}`) with Conversion's dual-wave mark at the top, instant `⌘K` search trigger (`0ms` open latency), 3 primary view buttons (`{colors.primary}` when active), and user session footer.

### Slide-Over Delivery Inspector
- **Behavior:** `580px` right-docked panel entering along `cubic-bezier(0.32, 0.72, 0, 1)` in `240ms`, supporting `↑`/`↓` keyboard stepping across visible rows, `ESC` dismissal, single primary next-step card, and a collapsible property editor for analysts.

## Do's and Don'ts

### Do:
- **Do** keep row status indicators quiet with a single dot + text label and surface red/amber text only on overdue, rejected, or unassigned items.
- **Do** synchronize summary metrics and BI charts with active workspace filters so numbers never contradict the visible table.
- **Do** render only the single relevant next workflow action open by default in the delivery inspector, keeping administrative property edits collapsed until needed.
- **Do** restrict operational spreadsheet notes (`notes`) and import audit flags (`quality_flags`) strictly to the `analyst` role.

### Don't:
- **Don't** stack multiple colored badges per table cell or place uppercase eyebrow kickers above section headings.
- **Don't** animate keyboard-triggered surfaces such as the `⌘K` command palette.
- **Don't** mix evaluation helpers (profile switching or historical cutoff date controls) into the primary product header; keep them inside the floating evaluation capsule.
