import {
  BankIcon,
  BookOpenTextIcon,
  CalculatorIcon,
  ChatsCircleIcon,
  CloudArrowUpIcon,
  ColumnsIcon,
  EnvelopeOpenIcon,
  FileArrowDownIcon,
  FileMagnifyingGlassIcon,
  FolderLockIcon,
  GavelIcon,
  HeadphonesIcon,
  PaperPlaneTiltIcon,
  PenNibIcon,
  ScalesIcon,
  ScissorsIcon,
  ScrollIcon,
  SealCheckIcon,
  SignInIcon,
  VaultIcon,
} from "@phosphor-icons/react/dist/ssr";

const icons = {
  bank: BankIcon,
  book: BookOpenTextIcon,
  calculator: CalculatorIcon,
  chat: ChatsCircleIcon,
  upload: CloudArrowUpIcon,
  compare: ColumnsIcon,
  contact: EnvelopeOpenIcon,
  delivery: FileArrowDownIcon,
  review: FileMagnifyingGlassIcon,
  confidential: FolderLockIcon,
  gavel: GavelIcon,
  headphones: HeadphonesIcon,
  send: PaperPlaneTiltIcon,
  order: PenNibIcon,
  scales: ScalesIcon,
  redaction: ScissorsIcon,
  scroll: ScrollIcon,
  seal: SealCheckIcon,
  signIn: SignInIcon,
  vault: VaultIcon,
};

export type PublicIconName = keyof typeof icons;

export function PublicIcon({ name, className = "size-4" }: { name: PublicIconName; className?: string }) {
  const Icon = icons[name];
  return <Icon className={`ls-publicIcon ${className}`} weight="duotone" aria-hidden />;
}
