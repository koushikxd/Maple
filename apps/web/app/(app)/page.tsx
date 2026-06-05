"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useCreateProject, useProjects } from "@/lib/api";

const toSlug = (name: string) =>
  name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const ProjectsPage = () => {
  const router = useRouter();
  const projects = useProjects();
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
      router.push(`/dashboard/${projectId}`);
    } catch (error) {
      toast.error("Could not create project", {
        description: error instanceof Error ? error.message : "Try again.",
      });
      setCreating(false);
    }
  };

  let content: React.ReactNode;
  if (projects === undefined) {
    content = (
      <div className="flex justify-center py-10">
        <Spinner />
      </div>
    );
  } else if (projects.length === 0) {
    content = (
      <p className="py-10 text-center text-muted-foreground text-sm">
        No projects yet. Create your first one above.
      </p>
    );
  } else {
    content = (
      <ul className="grid gap-2">
        {projects.map((project) => (
          <li key={project._id}>
            <Link href={`/dashboard/${project._id}`}>
              <Card className="transition-colors hover:bg-accent">
                <CardContent className="flex items-center justify-between py-4">
                  <span className="font-medium">{project.name}</span>
                  <span className="text-muted-foreground text-xs">
                    {project.slug}
                  </span>
                </CardContent>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="mx-auto grid w-full max-w-2xl gap-6">
      <header className="grid gap-1">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">
          Projects
        </h1>
        <p className="text-muted-foreground text-sm">
          Pick a project to open its dashboard, or create a new one.
        </p>
      </header>

      <form className="flex gap-2" onSubmit={handleCreate}>
        <Input
          aria-label="New project name"
          onChange={(event) => setName(event.target.value)}
          placeholder="New project name"
          value={name}
        />
        <Button disabled={creating} type="submit">
          {creating ? <Spinner /> : "Create"}
        </Button>
      </form>

      {content}
    </section>
  );
};

export default ProjectsPage;
