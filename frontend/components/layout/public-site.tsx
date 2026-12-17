import Link from "next/link";
import { ArrowRight, AudioLines, Scale } from "lucide-react";

const publicLinks = [
  ["About", "/about"],
  ["Services", "/services"],
  ["Samples", "/samples"],
  ["Pricing", "/pricing"],
  ["Contact", "/contact"],
  ["Confidentiality", "/confidentiality"],
] as const;

export function PublicHeader() {
  return <header className="relative z-10 mx-auto flex min-h-[76px] max-w-[1200px] items-center justify-between gap-4 px-6 py-3 lg:px-10">
    <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="LexScribe home"><span className="grid size-9 place-items-center rounded-xl bg-navy text-white"><AudioLines className="size-5" strokeWidth={2} /></span><span className="font-display text-[21px] font-bold tracking-tight text-navy">LexScribe</span></Link>
    <nav aria-label="Main navigation" className="hidden items-center gap-4 text-sm font-semibold text-navy-soft xl:flex">{publicLinks.map(([label, href]) => <Link key={href} className="transition-colors hover:text-terracotta" href={href}>{label}</Link>)}</nav>
    <details className="relative xl:hidden"><summary className="cursor-pointer list-none rounded-btn border border-line px-3 py-2 text-sm font-semibold text-navy">Menu</summary><nav aria-label="Mobile navigation" className="absolute right-0 top-12 z-30 grid min-w-48 gap-1 rounded-card border border-line bg-white p-2 shadow-pop">{publicLinks.map(([label, href]) => <Link key={href} className="rounded-lg px-3 py-2 text-sm font-semibold text-navy hover:bg-cream" href={href}>{label}</Link>)}<Link className="rounded-lg px-3 py-2 text-sm font-semibold text-navy hover:bg-cream" href="/register">Create account</Link><Link className="rounded-lg px-3 py-2 text-sm font-semibold text-navy hover:bg-cream" href="/login">Sign in</Link></nav></details>
    <div className="flex shrink-0 items-center gap-2"><Link href="/login" className="hidden px-2 py-2 text-sm font-semibold text-navy hover:text-terracotta sm:inline-flex">Sign in</Link><Link href="/register" className="inline-flex items-center gap-2 rounded-btn bg-[#2563eb] px-3 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1d4ed8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563eb] sm:px-4"><span className="sm:hidden">Join</span><span className="hidden sm:inline">Create account</span></Link></div>
  </header>;
}

export function PublicFooter() {
  return <footer className="bg-white px-6 pb-6 pt-12 lg:px-10 lg:pt-16">
    <div className="mx-auto max-w-[1120px]">
      <section className="relative overflow-hidden rounded-[24px] bg-cream px-6 py-8 sm:px-10 sm:py-10">
        <div aria-hidden className="pointer-events-none absolute -right-12 -top-24 size-64 rounded-full bg-white/50" />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-xl">
            <p className="eyebrow">Ready when you are</p>
            <h2 className="mt-2 font-display text-2xl font-bold text-navy sm:text-3xl">Start with the record you have.</h2>
            <p className="mt-2 text-sm leading-6 text-muted">Tell us about your proceeding and delivery needs, then review your quote before placing an order.</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <Link href="/pricing#quote-estimator" className="inline-flex min-h-11 items-center gap-2 rounded-btn bg-amber px-5 py-3 text-sm font-semibold text-navy shadow-sm transition-colors hover:bg-amber-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta">Get an estimate <ArrowRight className="size-4" /></Link>
            <Link href="/contact" className="inline-flex min-h-11 items-center rounded-btn border border-navy/20 bg-white/70 px-5 py-3 text-sm font-semibold text-navy transition-colors hover:bg-white">Contact us</Link>
          </div>
        </div>
      </section>

      <div className="grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr] lg:py-14">
        <div>
          <Link href="/" className="inline-flex items-center gap-3" aria-label="LexScribe home">
            <span className="grid size-10 place-items-center rounded-xl bg-navy text-white"><Scale className="size-5 text-amber" strokeWidth={1.7} /></span>
            <span><span className="block font-display text-xl font-bold text-navy">LexScribe</span><span className="mt-0.5 block text-[9px] tracking-[0.28em] text-muted">SOLUTIONS</span></span>
          </Link>
          <p className="mt-4 max-w-xs text-sm leading-6 text-muted">Legal transcription and proofreading for the record that matters.</p>
        </div>

        <FooterLinkGroup title="Services" links={[["Transcription services", "/services"], ["Pricing", "/pricing"], ["Get an estimate", "/pricing#quote-estimator"], ["Contact", "/contact"]]} />
        <FooterLinkGroup title="Explore" links={[["About", "/about"], ["Samples", "/samples"], ["Confidentiality", "/confidentiality"]]} />
        <FooterLinkGroup title="Your account" links={[["Sign in", "/login"], ["Create an account", "/register"]]} />
      </div>

      <div className="flex flex-col gap-3 border-t border-line pt-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>© LexScribe Solutions</p>
        <p>Legal transcription, thoughtfully done.</p>
      </div>
    </div>
  </footer>;
}

function FooterLinkGroup({ title, links }: { title: string; links: readonly (readonly [string, string])[] }) {
  return <nav aria-label={title}>
    <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-navy">{title}</h3>
    <ul className="mt-4 space-y-3">
      {links.map(([label, href]) => <li key={`${label}-${href}`}><Link href={href} className="text-sm text-muted transition-colors hover:text-terracotta focus-visible:text-terracotta">{label}</Link></li>)}
    </ul>
  </nav>;
}
