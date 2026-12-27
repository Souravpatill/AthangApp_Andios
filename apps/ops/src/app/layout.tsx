import type { ReactNode } from "react";

export const metadata = {
  title: "Athang Dairy Farm — Ops",
  description: "Owner & Delivery Operations PWA",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
