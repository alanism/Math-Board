import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { startPwa } from "./pwa";
import { App } from "./App";
import "./styles/app.css";

startPwa();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
