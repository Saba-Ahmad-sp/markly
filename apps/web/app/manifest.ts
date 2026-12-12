import type { MetadataRoute } from "next";

/** Installable PWA. `share_target` puts Markly in Android's share sheet (PLAN.md §9a, M7). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Markly",
    short_name: "Markly",
    description: "Save YouTube videos and Shorts into collections in two taps.",
    start_url: "/",
    display: "standalone",
    background_color: "#141618",
    theme_color: "#141618",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
    share_target: {
      action: "/share/receive",
      method: "POST",
      enctype: "application/x-www-form-urlencoded",
      params: { title: "title", text: "text", url: "url" },
    },
  };
}
