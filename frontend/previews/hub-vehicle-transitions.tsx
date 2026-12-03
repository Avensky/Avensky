import { createRoot } from "react-dom/client";
import { StrictMode } from "react";
import { Preview } from "./HubVehicleTransitionPreview";

createRoot(document.getElementById("root")!).render(<StrictMode><Preview /></StrictMode>);
