import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { ClientRootProvider } from "@/components/layout/ClientRootProvider";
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
    "Interactive 3D Smart Restaurant Kitchen & Food Waste Intelligence Platform powered by Supabase PostgreSQL, Google Gemini, YOLO/OpenCV, and XGBoost.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} dark`}>
      <body className="min-h-screen bg-[#090d0b] text-slate-100 antialiased selection:bg-[#2ecc71]/30 selection:text-white">
        <ClientRootProvider>{children}</ClientRootProvider>
      </body>
    </html>
  );
}
