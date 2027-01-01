import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pure Life Scanner",
    short_name: "Pure Life",
    description: "Escanea productos y entiende su etiqueta de forma simple y clara.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait",
    background_color: "#0a1f1a",
    theme_color: "#0a1f1a",
    lang: "es",
    dir: "ltr",
    categories: ["food", "health", "utilities"],
    icons: [
      { src: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png?v=2", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png?v=2", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      {
        name: "Escanear",
        short_name: "Escanear",
        description: "Abrir la cámara para escanear una etiqueta",
        url: "/?scan=1",
        icons: [{ src: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
