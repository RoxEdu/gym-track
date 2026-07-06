import "./globals.css";
import type { Metadata, Viewport } from "next";
import Providers from "./providers";

export const metadata: Metadata = {
  title: "GymTrack",
  description: "A serious progress tracker for serious lifters.",
  manifest: "/manifest.webmanifest",
  applicationName: "GymTrack",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "GymTrack" },
};

export const viewport: Viewport = {
  themeColor: "#0F0F11",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
