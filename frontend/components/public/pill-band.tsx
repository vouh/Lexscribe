import type { ReactNode } from "react";
import Link from "next/link";
import { PublicIcon } from "./icons";

const pills = [
  ["Hearings", "/services"], ["Texas UFM", "/formats/texas-ufm"], ["Depositions", "/services"],
  ["Federal Format", "/formats/federal"], ["Trials", "/services"], ["Proofreading", "/services"],
  ["Sworn Statements", "/services"], ["Plain Verbatim", "/formats/plain-verbatim"],
  ["PDF & DOCX", "/delivery"], ["Redaction", "/redaction"], ["Second Review", "/how-it-works/human-verification"],
  ["Rush Delivery", "/pricing"],
];

/** The one closing call to action on every public page, with tilted service pills. `children` is the main button. */
export function PillBand({ children }: { children: ReactNode }) {
  return (
    <section className="ls-pillBand" aria-labelledby="pill-band-title">
      <h2 id="pill-band-title">Let&apos;s put your <span>next record on paper.</span></h2>
      <div className="ls-actions">
        {children}
        <Link href="/contact" className="ls-outline"><PublicIcon name="contact" className="size-4" /> Contact Us</Link>
      </div>
      <ul className="ls-pills">
        {pills.map(([label, href]) => <li key={label}><Link href={href}>{label}</Link></li>)}
      </ul>
    </section>
  );
}
