import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "SmartLecture - CCTU",
    short_name: "SmartLecture",
    description: "Lecture reminders, lecturer confirmation and live timetable updates.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0f2a22",
    theme_color: "#0f2a22",
    categories: ["education", "productivity"],
    icons: [
      { src: "/pwa-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/pwa-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}