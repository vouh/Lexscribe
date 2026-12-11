import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LexScribe Solutions", template: "%s · LexScribe" },
  description: "Secure legal transcription & proofreading — Texas UFM, Federal and Plain Verbatim.",
};

// Runs before first paint so a saved (or system) dark preference never flashes the light theme.
const themeScript = `(function(){try{var s=localStorage.getItem('lexscribe-theme');var d=s?s==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className="h-full antialiased"
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
