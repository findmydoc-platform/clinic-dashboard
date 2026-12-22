# Components

- Keep business UI in `src/features` and domain-neutral UI in `src/components/ui`. Never recreate global `atoms`, `molecules`, `organisms` or `templates` under `src/components`.
- Follow `docs/engineering/frontend-architecture.md` for Atomic classification and import boundaries.
- Use BrandMark with canonical public/brand assets. Never replace the wordmark with plain text.
- Keep server data access outside reusable components. Use shared UI primitives before adding local ones.
- Add deterministic Storybook stories for reusable components and cover keyboard behavior for interactive ones.
