import { createContext, type ReactNode, useContext } from "react";
import { type Theme, useTheme } from "./useTheme";

// === PUBLIC API ===

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useThemeContext(): { theme: Theme; toggleTheme: () => void } {
  const theme = useContext(ThemeContext);
  if (!theme) {
    throw new Error("useThemeContext: render inside <ThemeProvider>.");
  }
  return theme;
}

// === PRIVATE HELPERS ===

const ThemeContext = createContext<{ theme: Theme; toggleTheme: () => void } | null>(null);
