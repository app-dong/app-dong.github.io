/* eslint-disable @next/next/no-page-custom-font, @next/next/no-sync-scripts -- فونت سراسری App Router و config.js سازگار با GitHub Pages */
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "@/components/dong/dong.css";

export const metadata: Metadata = {
  title: "دونگ — تقسیم هزینه‌های گروهی",
  description: "دونگ: تقسیم هزینه‌های گروهی میان دوستان و همکاران، محاسبه بدهی و طلب و تسویه ساده و دقیق",
  applicationName: "دونگ",
  manifest: "./manifest.webmanifest?v=4",
  icons: {
    icon: "./icon-v4-192.png",
    apple: "./icon-v4-512.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  colorScheme: "light dark",
  themeColor: "#2563eb",
};

const themeInitScript = `try{var t=localStorage.getItem('dong_theme');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t);else document.documentElement.removeAttribute('data-theme');var dk=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.style.colorScheme=dk?'dark':'light';var mc=document.querySelector('meta[name="theme-color"]');if(mc)mc.setAttribute('content',dk?'#0c1018':'#2563eb');}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
        <script src="./config.js" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
