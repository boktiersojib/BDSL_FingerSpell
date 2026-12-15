import type { Metadata } from "next";
import { Hind_Siliguri, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const hindSiliguri = Hind_Siliguri({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-hind-siliguri",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: "BdSL Fingerspelling Studio — Learn Bangla Sign Language",
  description:
    "Interactive, privacy-first Bangla Sign Language (BdSL) fingerspelling tutor powered by local MediaPipe hand tracking and TensorFlow.js.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="bn"
      className={`${hindSiliguri.variable} ${plusJakartaSans.variable}`}
    >
      <body className="min-h-screen bg-cream-100 text-slate-800 antialiased selection:bg-teal-700/15 selection:text-teal-900">
        {children}
      </body>
    </html>
  );
}
