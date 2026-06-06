"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";

const email = z.string().email("Enter a valid email.");
const password = z.string().min(8, "Password must be at least 8 characters.");

const schemas = {
  signin: z.object({ email, password }),
  signup: z.object({
    name: z.string().min(1, "Enter your name."),
    email,
    password,
  }),
} as const satisfies Record<string, z.ZodType>;

type Mode = keyof typeof schemas;

const copy = {
  signin: {
    title: "Welcome back",
    subtitle: "Sign in to your Maple account.",
    action: "Sign in",
    pending: "Signing in…",
    switchPrompt: "Don't have an account?",
    switchAction: "Sign up",
  },
  signup: {
    title: "Create your account",
    subtitle: "Start analyzing performance tests in seconds.",
    action: "Create account",
    pending: "Creating account…",
    switchPrompt: "Already have an account?",
    switchAction: "Sign in",
  },
} as const satisfies Record<Mode, Record<string, string>>;

type AuthRequest =
  | ReturnType<typeof authClient.signIn.email>
  | ReturnType<typeof authClient.signUp.email>;

export const AuthForm = () => {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const text = copy[mode];

  const toggle = () => {
    setMode((prev) => (prev === "signin" ? "signup" : "signin"));
    setError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const data = Object.fromEntries(new FormData(event.currentTarget));

    if (mode === "signin") {
      const parsed = schemas.signin.safeParse(data);
      if (!parsed.success) {
        return reject(parsed);
      }
      await finish(authClient.signIn.email(parsed.data));
    } else {
      const parsed = schemas.signup.safeParse(data);
      if (!parsed.success) {
        return reject(parsed);
      }
      await finish(authClient.signUp.email(parsed.data));
    }
  };

  const reject = (parsed: { error: z.ZodError }) =>
    setError(parsed.error.issues[0]?.message ?? "Check your details.");

  const finish = async (request: AuthRequest) => {
    setPending(true);
    const { error: authError } = await request;
    setPending(false);

    if (authError) {
      const message = authError.message ?? "Something went wrong.";
      setError(message);
      toast.error(`${text.action} failed`, { description: message });
      return;
    }

    toast.success(mode === "signin" ? "Welcome back" : "Account created");
    router.push("/");
    router.refresh();
  };

  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className="mx-auto flex w-full max-w-sm flex-col gap-8"
      initial={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
    >
      <AnimatePresence initial={false} mode="wait">
        <motion.div
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col gap-1.5"
          exit={{ opacity: 0, y: -8 }}
          initial={{ opacity: 0, y: 8 }}
          key={mode}
          transition={{ duration: 0.2, ease: "easeOut" }}
        >
          <h1 className="font-heading font-semibold text-2xl tracking-tight">
            {text.title}
          </h1>
          <p className="text-muted-foreground text-sm">{text.subtitle}</p>
        </motion.div>
      </AnimatePresence>

      <form className="flex flex-col gap-4" noValidate onSubmit={handleSubmit}>
        {mode === "signup" ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="name">Name</Label>
            <Input
              autoComplete="name"
              id="name"
              name="name"
              placeholder="Ada Lovelace"
            />
          </div>
        ) : null}

        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
            autoComplete="email"
            id="email"
            name="email"
            placeholder="you@example.com"
            type="email"
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="password">Password</Label>
          <Input
            autoComplete={
              mode === "signin" ? "current-password" : "new-password"
            }
            id="password"
            name="password"
            type="password"
          />
        </div>

        {error ? (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        ) : null}

        <Button className="mt-2 w-full" disabled={pending} type="submit">
          {pending ? text.pending : text.action}
        </Button>
      </form>

      <p className="text-center text-muted-foreground text-sm">
        {text.switchPrompt}{" "}
        <button
          className="font-medium text-foreground underline-offset-4 hover:underline"
          onClick={toggle}
          type="button"
        >
          {text.switchAction}
        </button>
      </p>
    </motion.div>
  );
};
