import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "La Cancha - Organiza tu partido",
  description:
    "Crea un partido, comparte el link y deja que cada uno se anote.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-full bg-emerald-950 text-slate-50">
        <div className="min-h-full">{children}</div>
      </body>
    </html>
  );
}
