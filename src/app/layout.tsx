import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { Plus_Jakarta_Sans, Noto_Sans_TC } from "next/font/google";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["500", "600", "700", "800"], variable: "--font-jakarta" });
const noto = Noto_Sans_TC({ subsets: ["latin"], weight: ["500", "700", "900"], variable: "--font-noto-tc" });

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#60a5fa",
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
    <html lang="en" className={`${jakarta.variable} ${noto.variable}`}>
      <body className="antialiased overflow-hidden touch-manipulation">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
