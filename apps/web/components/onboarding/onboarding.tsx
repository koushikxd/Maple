"use client";

import { ArrowRightIcon } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { writeActiveProjectCookie } from "@/lib/active-project";
import { useCreateProject } from "@/lib/api";

const toSlug = (name: string) =>
  name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/**
 * First-run screen: the user has no projects yet. Creating one makes it the
 * default, persists it to the active-project cookie, then refreshes so the app
 * layout re-resolves and drops them into the project shell.
 */
export const Onboarding = () => {
  const router = useRouter();
  const createProject = useCreateProject();
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const slug = toSlug(name);
    if (!slug) {
      toast.error("Enter a project name.");
      return;
    }
    setCreating(true);
    try {
      const projectId = await createProject({ name: name.trim(), slug });
      writeActiveProjectCookie(projectId);
      router.refresh();
    } catch (error) {
      toast.error("Could not create project", {
        description: error instanceof Error ? error.message : "Try again.",
      });
      setCreating(false);
    }
  };

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="grid w-full max-w-md gap-8">
        <header className="grid justify-items-center gap-4 text-center">
          <span className="flex size-12 items-center justify-center overflow-hidden rounded-xl shadow-sm">
            <Image
              alt="Maple"
              className="size-full object-cover"
              height={96}
              priority
              src="/app-logo.jpeg"
              width={96}
            />
          </span>
          <div className="grid gap-1.5">
            <h1 className="font-heading font-semibold text-2xl tracking-tight">
              Create your first project
            </h1>
            <p className="text-balance text-muted-foreground text-sm">
              Projects keep your performance artifacts, runs, and findings
              together. This one becomes your default — you can add more later.
            </p>
          </div>
        </header>

        <form className="grid gap-3" onSubmit={handleCreate}>
          <Input
            aria-label="Project name"
            autoFocus
            disabled={creating}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Checkout API"
            value={name}
          />
          <Button className="w-full" disabled={creating} type="submit">
            {creating ? (
              <Spinner />
            ) : (
              <>
                Create project
                <ArrowRightIcon aria-hidden />
              </>
            )}
          </Button>
        </form>
      </div>
    </main>
  );
};
