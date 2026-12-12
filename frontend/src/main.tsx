import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { APIProvider } from "@vis.gl/react-google-maps";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

const mapsKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? "";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <APIProvider apiKey={mapsKey} libraries={["places"]}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </APIProvider>
    </QueryClientProvider>
  </StrictMode>,
);
