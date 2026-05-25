# Cruize

AI-driven performance analysis and regression detection for existing test and observability data.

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
