import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Athang Dairy Farm — Ops",
    short_name: "Athang Ops",
    description: "6:00 AM Morning Delivery Route & Operations PWA",
    start_url: "/",
    display: "standalone",
    background_color: "#FDFBF7",
    theme_color: "#1B4332",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
