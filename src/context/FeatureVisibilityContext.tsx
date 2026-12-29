import { createContext, useContext, useState, type ReactNode } from "react";
import {
  DEFAULT_FEATURE_VISIBILITY,
  FEATURE_VISIBILITY_STORAGE_KEY,
  parseStoredFeatureVisibility,
  type FeatureVisibilitySettings,
} from "@/lib/featureVisibility";

interface FeatureVisibilityContextValue {
  featureVisibility: FeatureVisibilitySettings;
  updateFeatureVisibility: <K extends keyof FeatureVisibilitySettings>(
    setting: K,
    value: FeatureVisibilitySettings[K],
  ) => void;
  resetFeatureVisibility: () => void;
}

const FeatureVisibilityContext = createContext<FeatureVisibilityContextValue>({
  featureVisibility: DEFAULT_FEATURE_VISIBILITY,
  updateFeatureVisibility: () => {},
  resetFeatureVisibility: () => {},
});

/** Which areas and pages the user wants to see. Stored in this browser only. */
export function FeatureVisibilityProvider({ children }: { children: ReactNode }) {
  const [featureVisibility, setFeatureVisibility] = useState<FeatureVisibilitySettings>(() =>
    parseStoredFeatureVisibility(localStorage.getItem(FEATURE_VISIBILITY_STORAGE_KEY)),
  );

  function updateFeatureVisibility<K extends keyof FeatureVisibilitySettings>(
    setting: K,
    value: FeatureVisibilitySettings[K],
  ) {
    setFeatureVisibility((previousSettings) => {
      const nextSettings = { ...previousSettings, [setting]: value };
      localStorage.setItem(FEATURE_VISIBILITY_STORAGE_KEY, JSON.stringify(nextSettings));
      return nextSettings;
    });
  }

  function resetFeatureVisibility() {
    localStorage.removeItem(FEATURE_VISIBILITY_STORAGE_KEY);
    setFeatureVisibility(DEFAULT_FEATURE_VISIBILITY);
  }

  return (
    <FeatureVisibilityContext.Provider
      value={{ featureVisibility, updateFeatureVisibility, resetFeatureVisibility }}
    >
      {children}
    </FeatureVisibilityContext.Provider>
  );
}

export function useFeatureVisibility() {
  return useContext(FeatureVisibilityContext);
}
