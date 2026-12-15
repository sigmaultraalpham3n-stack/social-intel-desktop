import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles/global.css";
import "./styles/admin.css";
import { applyStoredTheme } from "./lib/theme";
import { applyStoredPrefs } from "./lib/prefs";
import { installVisitTracking } from "./lib/visit";
import { installTabTiming } from "./lib/tabtime";
import { hydrateDataCache } from "./lib/useData";

applyStoredTheme();
applyStoredPrefs();
installVisitTracking();
installTabTiming();

const root = document.getElementById("root");
if (!root) throw new Error("Root element missing");
// Saved results first (a few milliseconds), so the first page draws with real data instead of "Loading…".
void hydrateDataCache().finally(() => {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
