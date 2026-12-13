import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { StatusScreen } from "./app/StatusScreen";
import "./styles.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Missing #root element.");
}
createRoot(root).render(
  <StrictMode>
    <StatusScreen />
  </StrictMode>,
);
