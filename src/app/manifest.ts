import type { MetadataRoute } from "next";

// Installable on a phone's home screen (ADR 0051): opens on the Inbox, like WhatsApp. Needed on iPhone for alerts.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Cornerstone Admissions",
    short_name: "Admissions",
    description: "Cornerstone School admissions: WhatsApp inbox, families and visits.",
    start_url: "/inbox",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
