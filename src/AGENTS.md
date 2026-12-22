# Application source

Nested `AGENTS.md` files narrow these `src/**` rules. Use Component-Driven Development (CDD) through Storybook, Component Story Format (CSF) and Hexagonal Architecture (Ports & Adapters).

## UI

- Prefer typography, spacing, grouping, inline metadata, icons or separators. Use pill labels and badges sparingly. Reserve them for compact states, counts or selectable filters where shape conveys meaning or interaction. For ordinary taxonomy or repeated labels, only use pills when an approved design specifically requires them.
- Treat light and dark mode as supported states for every UI change.
- Use light mode for the default handoff screenshot.
- Account for both themes in colors, surfaces, borders, states, charts, and image overlays. A separate dark-mode screenshot is not required by default.
- Require a dark-mode visual check and screenshot when a change affects theme behavior, colors, contrast, status states, overlays, or fixes a dark-mode regression.
