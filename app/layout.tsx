import type { Metadata } from "next";
import "./globals.css";
import "./crm.css";

export const metadata: Metadata = {
  title: "ONE — Business workspace",
  description: "One place to understand and operate your business.",
};

export default function RootLayout({children}: Readonly<{children: React.ReactNode}>) {
  return <html lang="en" suppressHydrationWarning>
    <head>
      <script dangerouslySetInnerHTML={{ __html: `
        try {
          if (localStorage.getItem('one.theme') === 'light') document.documentElement.dataset.theme = 'light';
        } catch {}
        try {
          if (!matchMedia('(prefers-reduced-motion: reduce)').matches && !sessionStorage.getItem('one.intro'))
            document.documentElement.dataset.boot = 'true';
        } catch {}
      ` }} />
    </head>
    <body>{children}</body></html>;
}
