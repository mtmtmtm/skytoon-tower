import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#8fd3fe",
};

export const metadata: Metadata = {
  title: "SkyToon Tower — 3D Cartoon SimTower",
  description:
    "Bird's-eye isometric 3D cartoon SimTower game featuring car parks, malls, commercial offices, residential apartments, smart lift dispatch, and live people traffic management.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "SkyToon Tower",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased overflow-hidden touch-manipulation">{children}</body>
    </html>
  );
}
