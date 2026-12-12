# Design

## Principle

One claim, shown, not told. The landing page opens on a real-looking request with three annotations (retired, rejected, ignored). Everything after it is evidence.

## Tokens (`frontend/app/globals.css`)

| Token | Value | Use |
|---|---|---|
| bg | #f6f6f3 | Page |
| panel | #fdfdfc | Cards, inputs |
| ink / ink-2 / ink-3 | #0c0d0f / #53575e / #8a8e95 | Text hierarchy |
| line | #e3e3de | Rings and dividers |
| stage | #0c0d0f | Code panels, final CTA |
| fuse | #f04a12 | The one action colour (Scan repo) |
| red / orange / violet / green | | Finding states only: rejected, ignored, retiring/conditional, fix |

Type: Geist for UI and display (600, −0.045em tracking), Geist Mono for code and repo names.

## States are colour-coded once, everywhere

| State | Colour | Meaning |
|---|---|---|
| Rejected / Already broken / Exploited | red | Fails now |
| Silently ignored / Response changed / Past support | orange | Works, but wrong |
| Retiring / Breaks on model switch / SDK upgrade | violet | Will fail on a known trigger |
| Fix side of the request diff | green | What to send instead |

## Pages

1. **Landing**: hero claim → request inspector → three ways a call breaks (sourced) → real issues → what Dependabot can't see → three steps with a real scan replay → agent → FAQ → CTA.
2. **Scan**: live agent feed while running, then summary (grade, headline, counts) + inbox (Fix first / Lower priority) + detail (why it matters, request diff, code, vendor quote, fix, agent).

## Motion

One orchestrated moment per view: the inspector annotations appear in sequence; the scan feed streams. Everything else is response to input. `prefers-reduced-motion` shows the final state.
