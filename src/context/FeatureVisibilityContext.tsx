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

// Storage can be unavailable (private mode, disabled) or full; the settings then only last for this page load
function readStoredFeatureVisibility(): FeatureVisibilitySettings {
  try {
    return parseStoredFeatureVisibility(localStorage.getItem(FEATURE_VISIBILITY_STORAGE_KEY));
  } catch {
    return DEFAULT_FEATURE_VISIBILITY;
  }
}

function writeStoredFeatureVisibility(settings: FeatureVisibilitySettings | null): void {
  try {
    if (settings) {
      localStorage.setItem(FEATURE_VISIBILITY_STORAGE_KEY, JSON.stringify(settings));
    } else {
      localStorage.removeItem(FEATURE_VISIBILITY_STORAGE_KEY);
    }
  } catch {
    // ignore, see above
  }
}

/** Which areas and pages the user wants to see. Stored in this browser only. */
export function FeatureVisibilityProvider({ children }: { children: ReactNode }) {
  const [featureVisibility, setFeatureVisibility] = useState<FeatureVisibilitySettings>(
    readStoredFeatureVisibility,
  );

  function updateFeatureVisibility<K extends keyof FeatureVisibilitySettings>(
    setting: K,
    value: FeatureVisibilitySettings[K],
  ) {
    // Written outside the state updater, which StrictMode runs twice
    const nextSettings = { ...featureVisibility, [setting]: value };
    setFeatureVisibility(nextSettings);
    writeStoredFeatureVisibility(nextSettings);
  }

  function resetFeatureVisibility() {
    writeStoredFeatureVisibility(null);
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
