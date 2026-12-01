import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "TrayTrack — Smarter Meals. Less Waste.",
  description:
    "AI-Powered Restaurant Intelligence & Food Waste Management Platform powered by Supabase PostgreSQL, Google Gemini, YOLO/OpenCV, and XGBoost.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-[#f6f8f7] text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
