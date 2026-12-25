import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { countVisits } from "./visits";
import "./tokens.css";

// dev only: ?now=2026-11-19T12:00Z pins the clock, to check a page as it looks on another day
const pinned = import.meta.env.DEV ? new URLSearchParams(location.search).get("now") : null;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App now={pinned ? new Date(pinned) : undefined} />
  </StrictMode>,
);

countVisits();
