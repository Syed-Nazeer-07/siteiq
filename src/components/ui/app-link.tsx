"use client";

import React, { useState } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";

/** Marks the link that was clicked until its page arrives, so CSS can answer the click at once. */
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <span data-pending hidden /> : null;
}

/**
 * A link between signed-in pages. Pointing at it or focusing it starts fetching
 * the page, so it is often already there by the time of the click. Pages nobody
 * reaches for are not fetched.
 */
export function AppLink({ children, ...props }: Omit<React.ComponentProps<typeof Link>, "href"> & { href: string }) {
  const pathname = usePathname();
  const [intent, setIntent] = useState(false);
  const want = () => setIntent(true);
  const drop = () => setIntent(false);

  return (
    <Link {...props} prefetch={intent && props.href !== pathname} onPointerEnter={want} onPointerLeave={drop} onFocus={want} onBlur={drop}>
      {children}
      <Pending />
    </Link>
  );
}
