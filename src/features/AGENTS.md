# Features

- Read `docs/engineering/frontend-architecture.md` before feature work. Use Atomic Design. Keep business UI in its owning feature and Atomic folders only under `components`.
- Exclude runtime demo sources, fixtures, browser storage and external command implementations from components. Exclude React, Next.js, DOM APIs and browser storage from models.
- Import other features only through their explicit `public.ts` contracts.
- Give every public component and Screen a direct colocated Storybook story.
