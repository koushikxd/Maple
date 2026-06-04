# Cruize

AI-driven performance analysis and regression detection for existing test and observability data.

## Convex setup

Use a per-developer Convex deployment for normal development.

```bash
pnpm --filter @workspace/api setup:convex:local
pnpm --filter @workspace/api setup:env
pnpm --filter @workspace/api exec convex env set BETTER_AUTH_SECRET '<secret>'
pnpm dev:api
```

Use `setup:convex` instead of `setup:convex:local` only when you intentionally want a cloud dev deployment.

## Adding components

To add components to your app, run the following command at the root of your `web` app:

```bash
pnpm dlx shadcn@latest add button -c apps/web
```

This places UI components in `apps/web/components/ui`.

## Using components

Use app-local imports from `apps/web`.

```tsx
import { Button } from "@/components/ui/button";
```
