import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Staffli B2B",
  description: "Internal B2B research tool",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
