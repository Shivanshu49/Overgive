import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Crossfire",
  description:
    "Crossfire tests AI agents before launch and finds how agents that each obey their own rules can lose money together.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
