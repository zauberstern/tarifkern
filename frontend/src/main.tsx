import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { lang, t } from "./i18n";
import "./styles.css";

document.documentElement.lang = lang;
document.title = t("TarifKern · Hausrat, Wohngebäude und Haftpflicht vergleichen");
const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing #root element.");
}
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
