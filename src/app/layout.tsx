import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SkyToon Tower — 3D Cartoon SimTower",
  description:
    "Bird's-eye isometric 3D cartoon SimTower game featuring car parks, malls, commercial offices, residential apartments, smart lift dispatch, and live people traffic management.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased overflow-hidden">{children}</body>
    </html>
  );
}
