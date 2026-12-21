import type { Metadata } from "next";
import { Fraunces, Mulish, IBM_Plex_Mono } from "next/font/google";
import { ConfirmModalProvider } from "@/components/ui/confirm-modal-provider";
import { ErrorModalProvider } from "@/components/ui/error-modal-provider";
import "./globals.css";

const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"] });
const mulish = Mulish({ variable: "--font-mulish", subsets: ["latin"] });
const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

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
      className={`${fraunces.variable} ${mulish.variable} ${plexMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        <ErrorModalProvider>
          <ConfirmModalProvider>{children}</ConfirmModalProvider>
        </ErrorModalProvider>
      </body>
    </html>
  );
}
