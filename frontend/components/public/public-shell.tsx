"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { PublicIcon } from "./icons";

import Image from "next/image";
import { Menu, Scale, X } from "lucide-react";
import { SplitLoginCard } from "@/components/auth/split-login-card";
import { SignInFailure, signInError } from "@/components/auth/role-gate";
import { publicApi } from "@/lib/api/public";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { PillBand } from "./pill-band";
import { SpectreCredit } from "./spectre-credit";

const nav = [
  { label: "Home", href: "/" },
  { label: "Services", href: "/services" },
  { label: "Formats", href: "/formats" },
  { label: "How It Works", href: "/how-it-works" },
  { label: "Confidentiality", href: "/confidentiality" },
  { label: "Pricing", href: "/pricing" },
  { label: "Contact Us", href: "/contact" },
];

const footerColumns = [
  {
    title: "Transcript Formats",
    links: [
      { label: "Compare Formats", href: "/formats" },
      { label: "Texas UFM", href: "/formats/texas-ufm" },
      { label: "Federal Format", href: "/formats/federal" },
      { label: "Plain Verbatim", href: "/formats/plain-verbatim" },
    ],
  },
  {
    title: "Our Process",
    links: [
      { label: "How It Works", href: "/how-it-works" },
      { label: "Transcript Review", href: "/how-it-works/human-verification" },
      { label: "Redaction & QA", href: "/redaction" },
      { label: "Transcript Delivery", href: "/delivery" },
    ],
  },
  {
    title: "Get Started",
    links: [
      { label: "About Us", href: "/about" },
      { label: "Services", href: "/services" },
      { label: "Pricing", href: "/pricing" },
      { label: "Estimate Cost", href: "/estimator" },
      { label: "Confidentiality", href: "/confidentiality" },
      { label: "Contact Us", href: "/contact" },
    ],
  },
];

const subscribeToYear = () => () => {};

function CopyrightYear() {
  const year = useSyncExternalStore(subscribeToYear, () => new Date().getFullYear(), () => null);
  return year ? <>{year} </> : null;
}

const LoginContext = createContext<() => void>(() => {});
export const usePublicLogin = () => useContext(LoginContext);

export function LoginButton({ children, className = "ls-primary" }: { children: ReactNode; className?: string }) {
  const openLogin = usePublicLogin();
  return <button type="button" onClick={openLogin} className={className}>{children}</button>;
}

/** Native dialog: the browser keeps keyboard focus inside and closes it with Escape. */
function LoginDialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    dialog?.querySelector("input")?.focus();
    return () => {
      dialog?.close();
      // The mobile menu closes when its Sign In is pressed, so fall back to the menu button.
      const back = opener instanceof HTMLElement && opener.isConnected && opener !== document.body
        ? opener
        : document.querySelector<HTMLElement>("[aria-controls='public-mobile-nav']");
      back?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} className="ls-dialog" aria-labelledby="auth-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {children}
    </dialog>
  );
}

export function PublicShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const landingHome = useRef("/client");
  const [loginOpen, setLoginOpen] = useState(false);

  const openLogin = () => setLoginOpen(true);

  return (
    <LoginContext.Provider value={openLogin}>
      <div className="ls-page">
        {children}
        <PillBand>
          <LoginButton><PublicIcon name="order" className="size-4" /> Order a Transcript</LoginButton>
        </PillBand>
        <footer className="ls-footer">
          <div className="ls-container">
            <div className="ls-footerGrid">
              <div className="ls-footerBrand">
                <Link href="/" className="ls-logo">
                  <Scale className="size-9" strokeWidth={1.7} aria-hidden />
                  <div>
                    <span className="ls-logoName">LexScribe</span>
                    <span className="ls-logoSub">SOLUTIONS</span>
                  </div>
                </Link>
                <strong>Accurate legal transcripts, <span>ready for your next case.</span></strong>
                <p>Legal transcription and proofreading in Texas UFM, Federal, and Plain Verbatim formats.</p>
              </div>
              {footerColumns.map((column) => (
                <nav key={column.title} className="ls-footerColumn" aria-label={column.title}>
                  <h3>{column.title}</h3>
                  <ul>
                    {column.links.map((link) => (
                      <li key={link.href}><Link href={link.href}>{link.label}</Link></li>
                    ))}
                    {column.title === "Get Started" && (
                      <li><button type="button" onClick={openLogin}>Client Login</button></li>
                    )}
                  </ul>
                </nav>
              ))}
            </div>

            <div className="ls-footerBottom">
              <span>© <CopyrightYear />LexScribe Solutions. All rights reserved.</span>
              <span>Texas Legal Transcription & Proofreading</span>
            </div>
            <SpectreCredit />
          </div>
        </footer>
        {loginOpen && (
        <LoginDialog onClose={() => setLoginOpen(false)}>
          <SplitLoginCard
            variant="stacked"
            panelLabel="CLIENT PORTAL"
            allowSelfRegister
            onClose={() => setLoginOpen(false)}
            onSignIn={async (email, password, code) => {
              try {
                const session = await publicApi.login(email, password, code);
                landingHome.current = session.must_change_password ? "/change-password" : session.home;
              } catch (err) {
                throw new SignInFailure(err);
              }
            }}
            onRegister={async (fields) => {
              try {
                await publicApi.register(fields);
              } catch (err) {
                throw new Error(signInError(err));
              }
            }}
            onSuccess={() => {
              setLoginOpen(false);
              router.push(landingHome.current);
            }}
          />
        </LoginDialog>
      )}

      </div>
    </LoginContext.Provider>
  );
}

export function PublicHeader() {
  const pathname = usePathname();
  const openLogin = usePublicLogin();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenuOpen(false);
      menuButton.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);
  const active = (href: string) => href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
  return (
        <header className={"ls-header"}>
          <Link href="/" className={"ls-logo"}>
            <Scale className="size-9" strokeWidth={1.7} aria-hidden />
            <div>
              <span className={"ls-logoName"}>LexScribe</span>
              <span className={"ls-logoSub"}>SOLUTIONS</span>
            </div>
          </Link>

          <nav className="ls-nav" aria-label="Main navigation">
            {nav.map((item) => (
              <Link key={item.href} href={item.href} aria-current={active(item.href) ? "page" : undefined}>{item.label}</Link>
            ))}
          </nav>

          <div className={"ls-headerActions"}>
            <div className={"ls-theme"}><ThemeToggle /></div>
            <button type="button" onClick={openLogin} className={"ls-signIn"}>Sign In</button>
            <button type="button" onClick={openLogin} className={`${"ls-primary"} ${"ls-headerOrder"}`}>
              <PublicIcon name="order" className="size-4" /> Start an Order
            </button>
            <button
              ref={menuButton}
              type="button"
              className={"ls-menuButton"}
              aria-label={menuOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={menuOpen}
              aria-controls="public-mobile-nav"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>

          {menuOpen && (
            <nav id="public-mobile-nav" className={"ls-mobileNav"} aria-label="Mobile navigation">
              {nav.map((item) => (
                <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)} aria-current={active(item.href) ? "page" : undefined}>{item.label}</Link>
              ))}
              <button type="button" onClick={() => { setMenuOpen(false); openLogin(); }}>Sign In</button>
            </nav>
          )}
        </header>
  );
}

/** A public page below the homepage: header strip with the page title and one line of context, then the content. */
export function PublicPage({ title, lead, image = "/landing/library-recreated.webp", children }: {
  title: string; lead?: string; image?: string; children: ReactNode;
}) {
  return (
    <PublicShell>
      <section className="ls-hero ls-subhero">
        <Image src={image} alt="" fill preload sizes="100vw" className="ls-cover" />
        <div className="ls-subheroShade" />
        <PublicHeader />
        <div className="ls-subheroContent">
          <h1>{title}</h1>
          {lead && <p>{lead}</p>}
        </div>
      </section>
      <main className="ls-container ls-submain">{children}</main>
    </PublicShell>
  );
}
