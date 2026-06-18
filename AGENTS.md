# GCOS Web Animate Test

Empty GCOS operator + interactive pair following the `GCOS_Web_Rive_Test` template structure.

## Standard architecture

- `config/events.yaml` owns the wire contract. It is intentionally empty except for `transport: ws` until animation controls are defined.
- `gcos-build` generates `@gcos/io`; app code should use generated `@gcos/io` helpers instead of hand-written WebSocket frames.
- Shared GCOS connection setup lives in `apps/shared/src/gcos-client.ts` and forces browser clients to connect to app-server `/ws` at the current origin.

## App roles

- `apps/operator/src/OperatorPage.tsx` is the React operator placeholder.
- `apps/interactive/src/main.ts` is the display placeholder.

## Change workflow

1. Add or edit events in `config/events.yaml` only when the wire payload changes.
2. Put shared contract/application metadata in `apps/shared/src/`.
3. Keep operator and interactive app code thin.
4. Run:

```bash
npm run typecheck
npm run build
```

## Run

```bash
node start.mjs
```

Open:

- `http://localhost:8102/apps/operator/`
- `http://localhost:8102/apps/interactive/`
