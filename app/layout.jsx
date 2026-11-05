import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

export const metadata = {
  title: "Blind Rankings CFB",
  description: "Drag and drop teams purely by resume data. Reveal identities only when you're ready to see who earned each slot.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}

