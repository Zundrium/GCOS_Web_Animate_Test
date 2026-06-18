# GCOS Web Animate Test

Empty GCOS operator + interactive starter based on `GCOS_Web_Rive_Test`.

## Quick start

```bash
node start.mjs
```

This installs dependencies if needed, runs `gcos-build`, and starts the app-server on port 8102.

Open:

- operator: `http://localhost:8102/apps/operator/`
- interactive: `http://localhost:8102/apps/interactive/`

Skip install/build if already done:

```bash
node start.mjs --skip-install --skip-build
```

## Source layout

- `config/events.yaml` - GCOS wire events; currently empty except for `transport: ws`.
- `apps/shared/src/gcos-client.ts` - shared GCOS connection helper.
- `apps/operator/src/OperatorPage.tsx` - React operator placeholder.
- `apps/interactive/src/main.ts` - interactive placeholder.
