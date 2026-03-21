import type { Metadata } from "next";
import "../styles/globals.css";
import { PreferenceBoot } from "@/components/app/PreferenceBoot";

export const metadata: Metadata = {
  title: "HRIS",
  description: "Enterprise HRIS",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <PreferenceBoot />
        {children}
      </body>
    </html>
  );
}

