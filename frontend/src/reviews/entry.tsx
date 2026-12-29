import { createRoot } from "react-dom/client";
import Reviews from "./Reviews";

const node = document.getElementById("root")!;
if (location.origin === "https://staging.avensky.com") {
  createRoot(node).render(<Reviews />);
} else {
  node.textContent = "Open road reviews from signed-in Avensky staging.";
}
