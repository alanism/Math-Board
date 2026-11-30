import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { startPwa } from "./pwa";
import { App } from "./App";
import "./styles/app.css";
import { applyCachedDesk } from "./model/desk";

applyCachedDesk(); // before the first paint, so the chosen desk never flashes bamboo
startPwa();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
