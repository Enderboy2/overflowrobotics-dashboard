import type { MetadataRoute } from "next";

/** Makes the dashboard installable ("Add to Home Screen"), which iPhones need for push notifications. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Overflow Dashboard",
    short_name: "Overflow",
    start_url: "/",
    display: "standalone",
    background_color: "#121110",
    theme_color: "#121110",
    icons: [{ src: "/brand/icon.png", sizes: "512x512", type: "image/png", purpose: "any" }],
  };
}
