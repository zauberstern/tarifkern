import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { lang } from "./i18n";
import "./styles.css";

document.documentElement.lang = lang;
const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing #root element.");
}
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
