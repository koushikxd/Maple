"use client";

import type { Id } from "@workspace/api/model";
import { CheckIcon, ChevronsUpDownIcon, PlusIcon } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { toast } from "sonner";

import { useActiveProject } from "@/components/providers/active-project";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { Spinner } from "@/components/ui/spinner";
import { useCreateProject, useProjects } from "@/lib/api";
import { cn } from "@/lib/utils";

const toSlug = (name: string) =>
  name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const Logo = () => (
  <span className="flex aspect-square size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg">
    <Image
      alt="Maple"
      className="size-full rounded-lg object-cover"
      height={64}
      loading="eager"
      src="/app-logo.jpeg"
      width={64}
    />
  </span>
);

export const AppLogo = () => (
  <SidebarMenu>
    <SidebarMenuItem>
      <SidebarMenuButton
        className="group-data-[collapsible=icon]:!size-12 group-data-[collapsible=icon]:!px-2 cursor-default px-2 hover:bg-transparent"
        size="lg"
      >
        <Logo />
        <span className="ml-1 min-w-0 flex-1 truncate text-left font-heading font-semibold text-lg capitalize">
          Maple
        </span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  </SidebarMenu>
);

const CreateProjectDialog = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const createProject = useCreateProject();
  const { setActiveProjectId } = useActiveProject();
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
      setActiveProjectId(projectId);
      toast.success("Project created", { description: name.trim() });
      setName("");
      onOpenChange(false);
    } catch (error) {
      toast.error("Could not create project", {
        description: error instanceof Error ? error.message : "Try again.",
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <form onSubmit={handleCreate}>
          <DialogHeader>
            <DialogTitle>Create project</DialogTitle>
            <DialogDescription>
              Spin up a new workspace for a service or test suite. It becomes
              your active project right away.
            </DialogDescription>
          </DialogHeader>
          <Input
            aria-label="Project name"
            autoFocus
            className="my-4"
            disabled={creating}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Checkout API"
            value={name}
          />
          <DialogFooter>
            <Button
              disabled={creating}
              onClick={() => onOpenChange(false)}
              type="button"
              variant="ghost"
            >
              Cancel
            </Button>
            <Button disabled={creating} type="submit">
              {creating ? <Spinner /> : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

/**
 * Top-left workspace switcher. Click to reveal the list of projects (the active
 * one is checked) or to create a new one. Selecting a project flips the
 * cookie-backed active project, which refetches every project-scoped query in
 * place — no navigation.
 */
export const ProjectSwitcher = () => {
  const projects = useProjects();
  const { activeProjectId, setActiveProjectId, activeProjectName } =
    useActiveProject();
  const [dialogOpen, setDialogOpen] = useState(false);

  const active = projects?.find((project) => project._id === activeProjectId);
  const activeName = active?.name ?? activeProjectName;

  const select = (projectId: Id<"projects">) => {
    if (projectId !== activeProjectId) {
      setActiveProjectId(projectId);
    }
  };

  return (
    <>
      <SidebarGroup className="pt-px">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="default"
                  tooltip={activeName}
                  variant="outline"
                >
                  <div className="flex aspect-square size-4 items-center justify-center rounded-sm bg-primary/10 font-medium text-[10px] text-primary uppercase">
                    {activeName ? activeName.charAt(0) : "P"}
                  </div>
                  <span className="min-w-0 flex-1 truncate text-left font-medium">
                    {activeName}
                  </span>
                  <ChevronsUpDownIcon
                    aria-hidden
                    className="ml-auto size-4"
                    strokeWidth={1.2}
                  />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="w-(--radix-dropdown-menu-trigger-width) min-w-56"
                side="bottom"
                sideOffset={4}
              >
                <DropdownMenuLabel className="text-muted-foreground text-xs">
                  Projects
                </DropdownMenuLabel>
                {projects?.map((project) => (
                  <DropdownMenuItem
                    className="gap-2"
                    key={project._id}
                    onSelect={() => select(project._id)}
                  >
                    <div className="flex aspect-square size-4 items-center justify-center rounded-sm border bg-background font-medium text-[9px] text-muted-foreground uppercase">
                      {project.name.charAt(0)}
                    </div>
                    <span className="truncate">{project.name}</span>
                    <CheckIcon
                      aria-hidden
                      className={cn(
                        "ml-auto size-4",
                        project._id === activeProjectId
                          ? "opacity-100"
                          : "opacity-0"
                      )}
                    />
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="gap-2"
                  onSelect={() => setDialogOpen(true)}
                >
                  <span className="flex size-5 items-center justify-center rounded-md border bg-background">
                    <PlusIcon aria-hidden className="size-3.5" />
                  </span>
                  <span className="text-muted-foreground">Create project</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>

      <CreateProjectDialog onOpenChange={setDialogOpen} open={dialogOpen} />
    </>
  );
};
