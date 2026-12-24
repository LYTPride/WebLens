import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  getPreferredThemeFromSystem,
  readStoredThemeChoice,
  readThemeFromDocument,
  resolveThemeForFirstPaint,
  type ThemeMode,
  writeStoredThemeChoice,
} from "./themeStorage";

const MOTION_KEY = "weblens-motion";

function storedMotion() {
  try {
    const value = localStorage.getItem(MOTION_KEY);
    if (value === "reduced" || value === "enhanced") return value === "reduced";
  } catch { /* 本地存储不可用时跟随系统 */ }
  return null;
}

type ThemeContextValue = {
  reducedMotion: boolean;
  toggleMotion: () => void;
  theme: ThemeMode;
  /** 用户显式切换并写入 localStorage */
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getInitialThemeState(): ThemeMode {
  if (typeof document !== "undefined") {
    const fromDom = readThemeFromDocument();
    if (fromDom === "light" || fromDom === "dark") return fromDom;
  }
  return resolveThemeForFirstPaint();
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [motionChoice, setMotionChoice] = useState(storedMotion);
  const [systemReduced, setSystemReduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const reducedMotion = motionChoice ?? systemReduced;

  useEffect(() => {
    if (motionChoice !== null) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setSystemReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [motionChoice]);

  const toggleMotion = useCallback(() => {
    setMotionChoice(!reducedMotion);
    try {
      localStorage.setItem(MOTION_KEY, reducedMotion ? "enhanced" : "reduced");
    } catch { /* 仍保留本次会话的选择 */ }
  }, [reducedMotion]);

  const [theme, setThemeState] = useState<ThemeMode>(getInitialThemeState);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  /** 未手动存偏好时，跟随系统色变化 */
  useEffect(() => {
    if (readStoredThemeChoice() !== null) return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => {
      setThemeState(mq.matches ? "light" : "dark");
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const setTheme = useCallback((mode: ThemeMode) => {
    writeStoredThemeChoice(mode);
    setThemeState(mode);
  }, []);

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
  }, [theme, setTheme]);

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      reducedMotion,
      toggleMotion,
    }),
    [theme, setTheme, toggleTheme, reducedMotion, toggleMotion],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
