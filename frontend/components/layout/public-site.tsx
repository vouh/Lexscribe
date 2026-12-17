import Link from "next/link";
import { AudioLines } from "lucide-react";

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
    <nav aria-label="Main navigation" className="hidden items-center gap-4 text-sm font-semibold text-navy-soft xl:flex">{publicLinks.map(([label, href]) => <Link key={href} className="transition-colors hover:text-terracotta" href={href}>{label}</Link>)}<Link className="transition-colors hover:text-terracotta" href="/staff-login">Staff sign in</Link></nav>
    <details className="relative xl:hidden"><summary className="cursor-pointer list-none rounded-btn border border-line px-3 py-2 text-sm font-semibold text-navy">Menu</summary><nav aria-label="Mobile navigation" className="absolute right-0 top-12 z-30 grid min-w-48 gap-1 rounded-card border border-line bg-white p-2 shadow-pop">{publicLinks.map(([label, href]) => <Link key={href} className="rounded-lg px-3 py-2 text-sm font-semibold text-navy hover:bg-cream" href={href}>{label}</Link>)}<Link className="rounded-lg px-3 py-2 text-sm font-semibold text-navy hover:bg-cream" href="/staff-login">Staff sign in</Link><Link className="rounded-lg px-3 py-2 text-sm font-semibold text-navy hover:bg-cream" href="/register">Create account</Link><Link className="rounded-lg px-3 py-2 text-sm font-semibold text-navy hover:bg-cream" href="/login">Sign in</Link></nav></details>
    <div className="flex shrink-0 items-center gap-2"><Link href="/login" className="hidden px-2 py-2 text-sm font-semibold text-navy hover:text-terracotta sm:inline-flex">Sign in</Link><Link href="/register" className="inline-flex items-center gap-2 rounded-btn bg-[#2563eb] px-3 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1d4ed8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563eb] sm:px-4"><span className="sm:hidden">Join</span><span className="hidden sm:inline">Create account</span></Link></div>
  </header>;
}

export function PublicFooter() {
  return <footer className="border-t border-line/70 px-6 py-7 lg:px-10"><div className="mx-auto flex max-w-[1120px] flex-col justify-between gap-4 text-sm text-muted sm:flex-row sm:items-center"><div><Link href="/" className="font-display text-base font-bold text-navy">LexScribe Solutions</Link><p className="mt-1">Secure transcription. Human-verified work.</p></div><nav aria-label="Footer navigation" className="flex flex-wrap gap-x-5 gap-y-2">{publicLinks.filter(([label]) => label !== "About").map(([label, href]) => <Link key={href} href={href} className={label === "Confidentiality" ? "font-semibold text-navy-soft hover:text-terracotta" : "hover:text-navy"}>{label}</Link>)}<Link href="/register" className="hover:text-navy">Create account</Link><Link href="/login" className="hover:text-navy">Client sign in</Link><Link href="/staff-login" className="hover:text-navy">Staff sign in</Link></nav></div></footer>;
}
