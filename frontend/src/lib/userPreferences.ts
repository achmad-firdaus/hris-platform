"use client";

export type ThemeMode = "system" | "light" | "dark";
export type DensityMode = "comfortable" | "compact";
export type MotionMode = "full" | "reduced";

export type UserPreferences = {
  theme: ThemeMode;
  density: DensityMode;
  motion: MotionMode;
  sidebarCollapsedDefault: boolean;
};

export const PREFERENCES_KEY = "hris.user.preferences";

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: "system",
  density: "comfortable",
  motion: "full",
  sidebarCollapsedDefault: false,
};

export function readUserPreferences(): UserPreferences {
  try {
    const raw = window.localStorage.getItem(PREFERENCES_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      theme:
        parsed.theme === "light" || parsed.theme === "dark" || parsed.theme === "system"
          ? parsed.theme
          : DEFAULT_PREFERENCES.theme,
      density: parsed.density === "compact" ? "compact" : "comfortable",
      motion: parsed.motion === "reduced" ? "reduced" : "full",
      sidebarCollapsedDefault: Boolean(parsed.sidebarCollapsedDefault),
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function writeUserPreferences(next: UserPreferences): void {
  window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(next));
}

export function applyUserPreferences(preferences: UserPreferences): void {
  const root = document.documentElement;
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const resolvedTheme =
    preferences.theme === "system" ? (prefersDark ? "dark" : "light") : preferences.theme;

  root.setAttribute("data-theme", resolvedTheme);
  root.setAttribute("data-density", preferences.density);
  root.setAttribute("data-motion", preferences.motion);
}

