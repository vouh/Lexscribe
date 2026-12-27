import Link from "next/link";
import { PublicIcon } from "./icons";

const pills = [
  ["Hearings", "/services"], ["Texas UFM", "/formats/texas-ufm"], ["Depositions", "/services"],
  ["Federal Format", "/formats/federal"], ["Trials", "/services"], ["Proofreading", "/services"],
  ["Sworn Statements", "/services"], ["Plain Verbatim", "/formats/plain-verbatim"],
  ["PDF & DOCX", "/delivery"], ["Redaction", "/redaction"], ["Second Review", "/how-it-works/human-verification"],
  ["Rush Delivery", "/pricing"],
];

/** Tilted service pills, shown before the footer on every public page. */
export function PillBand() {
  return (
    <section className="ls-pillBand" aria-labelledby="pill-band-title">
      <h2 id="pill-band-title">Let&apos;s put your <span>next record on paper.</span></h2>
      <Link href="/contact" className="ls-primary"><PublicIcon name="contact" className="size-4" /> Contact Us</Link>
      <ul className="ls-pills">
        {pills.map(([label, href]) => <li key={label}><Link href={href}>{label}</Link></li>)}
      </ul>
    </section>
  );
}
