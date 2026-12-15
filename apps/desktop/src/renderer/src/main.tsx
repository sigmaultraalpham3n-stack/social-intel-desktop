import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles/global.css";
import "./styles/admin.css";
import { applyStoredTheme } from "./lib/theme";
import { applyStoredPrefs } from "./lib/prefs";
import { installVisitTracking } from "./lib/visit";
import { installTabTiming } from "./lib/tabtime";

applyStoredTheme();
applyStoredPrefs();
installVisitTracking();
installTabTiming();

const root = document.getElementById("root");
if (!root) throw new Error("Root element missing");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
