# Tests

- Unit-test policy logic and deterministic business behavior.
- Isolate Storybook from real providers and external APIs.
- Select integration tests by affected approved system boundary and risk. Persistent storage is optional. Follow `.codex/skills/test-strategy/SKILL.md` for controlled sessions, synthetic data and resettable provider state.
- Keep the foundation E2E test public and data-less until authentication is implemented.
