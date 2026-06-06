const ALLOWED_LABELS = ["endpoint", "method", "service"] as const;
const BLOCKED_VALUES = ["hostname", "instance", "namespace", "pod"] as const;

type Label = (typeof ALLOWED_LABELS)[number];

export type Labels = Partial<Record<Label, string>>;

const isSafeValue = (value: string) =>
  !BLOCKED_VALUES.some((term) => value.toLowerCase().includes(term));

export const redact = (input: Record<string, unknown>): Labels =>
  Object.fromEntries(
    ALLOWED_LABELS.flatMap((key) => {
      const value = input[key];

      return typeof value === "string" && isSafeValue(value)
        ? [[key, value]]
        : [];
    })
  );
