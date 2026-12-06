import type { Metadata } from "next";
import "./globals.css";
import { AppProvider } from "@/components/AppProvider";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "PoE Build Atlas",
  description: "Path of Exile 1 build meta (GGG ladder) and prices (poe.ninja + poe.watch).",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">
        <AppProvider>
          <Header />
          <main className="flex-1 w-full max-w-7xl mx-auto px-4 py-6">{children}</main>
          <Footer />
        </AppProvider>
      </body>
    </html>
  );
}
