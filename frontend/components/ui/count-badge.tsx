import { cn } from "@/lib/utils";

/** Red number for things waiting. The link or button around it must say the number in words. */
export function CountBadge({ count, className }: { count: number; className?: string }) {
  if (count < 1) return null;
  return (
    <span aria-hidden="true" className={cn("grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold leading-none text-white", className)}>
      {count > 99 ? "99+" : count}
    </span>
  );
}
