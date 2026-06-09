"use client";

import { ChevronsUpDown, LogOutIcon, MoonIcon, SunIcon } from "lucide-react";
import { useRouter } from "next/navigation";

import { useTheme } from "@/components/providers/theme";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenuButton, useSidebar } from "@/components/ui/sidebar";
import { authClient } from "@/lib/auth-client";

export const UserMenu = () => {
  const { data: session } = authClient.useSession();
  const { mounted, resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const router = useRouter();
  const { isMobile } = useSidebar();

  // Gate session-derived text on `mounted`: the session is undefined during
  // SSR/first paint, so rendering the real user before hydration mismatches.
  const user = mounted ? session?.user : undefined;
  const name = user?.name ?? "User";
  const email = user?.email ?? "";
  const initials =
    name
      .split(" ")
      .map((part) => part[0])
      .filter(Boolean)
      .join("")
      .slice(0, 2)
      .toUpperCase() || "U";

  const handleSignOut = async () => {
    await authClient.signOut();
    router.refresh();
    router.push("/auth");
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton
          className="group-data-[collapsible=icon]:!size-12 group-data-[collapsible=icon]:!px-2 rounded-xl border border-border/60 bg-zinc-100/70 hover:bg-zinc-200/70 data-[state=open]:bg-zinc-200/70 dark:bg-[#222222] dark:data-[state=open]:bg-[#2a2a2a] dark:hover:bg-[#2a2a2a]"
          size="lg"
        >
          <Avatar className="size-8 rounded-lg after:rounded-lg">
            <AvatarFallback className="rounded-lg">{initials}</AvatarFallback>
          </Avatar>
          <div className="grid flex-1 text-left text-sm leading-tight">
            <span className="truncate font-semibold">{name}</span>
            <span className="truncate text-xs">{email}</span>
          </div>
          <ChevronsUpDown className="ml-auto size-4" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-[--radix-dropdown-menu-trigger-width] min-w-56 rounded-lg"
        side={isMobile ? "bottom" : "right"}
        sideOffset={4}
      >
        <DropdownMenuLabel className="p-0 font-normal">
          <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
            <Avatar className="size-8 rounded-lg after:rounded-lg">
              <AvatarFallback className="rounded-lg">{initials}</AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-semibold">{name}</span>
              <span className="truncate text-xs">{email}</span>
            </div>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={!mounted}
          onSelect={() => setTheme(dark ? "light" : "dark")}
        >
          {dark ? <SunIcon aria-hidden /> : <MoonIcon aria-hidden />}
          <span>{dark ? "Light mode" : "Dark mode"}</span>
          <DropdownMenuShortcut>D</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={handleSignOut}>
          <LogOutIcon aria-hidden />
          <span>Sign out</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
