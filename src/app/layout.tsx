import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Big Bowler Brand",
  description: "Step inside the Big Bowler Brand bowling club.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
