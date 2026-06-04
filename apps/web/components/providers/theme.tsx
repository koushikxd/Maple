"use client";

import * as React from "react";

const STORAGE_KEY = "theme";
const THEME_CLASS_NAMES = ["light", "dark"] as const;

type Theme = (typeof THEME_CLASS_NAMES)[number];
type ThemePreference = Theme | "system";
type ThemeContext = {
  mounted: boolean;
  resolvedTheme: Theme;
  setTheme: React.Dispatch<React.SetStateAction<ThemePreference>>;
  theme: ThemePreference;
};
type ThemeProviderProps = React.PropsWithChildren;

const DEFAULT_THEME = "system" satisfies ThemePreference;
const ThemeContext = React.createContext<ThemeContext | null>(null);

const getSystemTheme = (): Theme =>
  window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";

const getStoredTheme = (): ThemePreference => {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);

    if (value === "light" || value === "dark" || value === "system") {
      return value;
    }
  } catch {
    return DEFAULT_THEME;
  }

  return DEFAULT_THEME;
};

const getInitialTheme = (): ThemePreference =>
  typeof window === "undefined" ? DEFAULT_THEME : getStoredTheme();

const disableTransitions = () => {
  const style = document.createElement("style");
  style.textContent =
    "*,*::before,*::after{transition:none!important;animation:none!important}";
  document.head.appendChild(style);

  return () => {
    window.getComputedStyle(document.body);
    window.setTimeout(() => {
      style.remove();
    }, 1);
  };
};

const applyTheme = (theme: ThemePreference) => {
  const resolvedTheme = theme === "system" ? getSystemTheme() : theme;
  const enableTransitions = disableTransitions();

  document.documentElement.classList.remove(...THEME_CLASS_NAMES);
  document.documentElement.classList.add(resolvedTheme);
  document.documentElement.style.colorScheme = resolvedTheme;
  enableTransitions();

  return resolvedTheme;
};

const ThemeProvider = ({ children }: ThemeProviderProps) => {
  const [theme, setThemeState] =
    React.useState<ThemePreference>(getInitialTheme);
  const [resolvedTheme, setResolvedTheme] = React.useState<Theme>(() =>
    typeof window === "undefined" ? "light" : applyTheme(getInitialTheme())
  );
  const [mounted, setMounted] = React.useState(false);

  const setTheme = React.useCallback<
    React.Dispatch<React.SetStateAction<ThemePreference>>
  >((value) => {
    setThemeState((current) => {
      const next = typeof value === "function" ? value(current) : value;

      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        setResolvedTheme(applyTheme(next));

        return next;
      }

      setResolvedTheme(applyTheme(next));

      return next;
    });
  }, []);

  React.useEffect(() => {
    setMounted(true);
    setResolvedTheme(applyTheme(theme));
  }, [theme]);

  React.useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (theme === "system") {
        setResolvedTheme(applyTheme("system"));
      }
    };

    query.addEventListener("change", onChange);

    return () => {
      query.removeEventListener("change", onChange);
    };
  }, [theme]);

  React.useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) {
        return;
      }

      const next =
        event.newValue === "light" ||
        event.newValue === "dark" ||
        event.newValue === "system"
          ? event.newValue
          : DEFAULT_THEME;

      setThemeState(next);
      setResolvedTheme(applyTheme(next));
    };

    window.addEventListener("storage", onStorage);

    return () => {
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const value = React.useMemo<ThemeContext>(
    () => ({ mounted, resolvedTheme, setTheme, theme }),
    [mounted, resolvedTheme, setTheme, theme]
  );

  return (
    <ThemeContext.Provider value={value}>
      <ThemeHotkey />
      {children}
    </ThemeContext.Provider>
  );
};

const useTheme = () => {
  const context = React.useContext(ThemeContext);

  if (!context) {
    throw new Error("useTheme must be used within ThemeProvider");
  }

  return context;
};

const isTypingTarget = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
};

const ThemeHotkey = () => {
  const { resolvedTheme, setTheme } = useTheme();

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) {
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      if (event.key.toLowerCase() !== "d") {
        return;
      }

      if (isTypingTarget(event.target)) {
        return;
      }

      setTheme(resolvedTheme === "dark" ? "light" : "dark");
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [resolvedTheme, setTheme]);

  return null;
};

export { ThemeProvider, useTheme };
