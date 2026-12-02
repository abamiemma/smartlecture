import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/jetbrains-mono";
import PwaInstall from "@/components/pwa-install";
import PushToggle from "@/components/push-toggle";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "SmartLecture", template: "%s | SmartLecture" },
  description:
    "Lecture reminders, lecturer confirmation and live status for students, lecturers and the timetable office.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "SmartLecture" },
  icons: { icon: "/icon.svg", apple: "/pwa-icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#0f2a22",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        {children}
        <PwaInstall />
        <PushToggle />
      </body>
    </html>
  );
}