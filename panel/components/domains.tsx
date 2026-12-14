"use client";

import { useActionState, useEffect, useRef } from "react";
import { addDomainAction, setCatchAllAction, type CatchAllState, type DomainState } from "@/app/actions/domains";
import { SubmitButton } from "./form";
import { FormError, Input } from "./ui";

export function AddDomainForm({ slug }: { slug: string }) {
  const [state, action] = useActionState(addDomainAction, {} as DomainState);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.added) form.current?.reset();
  }, [state]);
  return (
    <form ref={form} action={action} className="grid gap-3">
      <input type="hidden" name="slug" value={slug} />
      <div className="flex gap-2">
        <Input name="host" placeholder="example.com" aria-label="Domain" autoComplete="off" spellCheck={false} required className="min-w-0 flex-1" />
        <SubmitButton pending="Checking DNS…" className="w-auto shrink-0 px-4">
          Add
        </SubmitButton>
      </div>
      <label className="flex items-center gap-2 text-[12px] text-muted">
        <input type="checkbox" name="www" defaultChecked /> Also add www, redirecting to the domain (root domains only, like example.com)
      </label>
      <FormError message={state.error} />
    </form>
  );
}

/** Domains → Other hostnames: turn the app's catch-all on or off. */
export function CatchAllForm({ slug, on }: { slug: string; on: boolean }) {
  const [state, action] = useActionState(setCatchAllAction, {} as CatchAllState);
  return (
    <form action={action} className="grid gap-3" data-testid="catch-all">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="on" value={on ? "0" : "1"} />
      <p className="text-[12px] text-muted">
        {on ? (
          <>
            <b className="text-foreground">On.</b> Every hostname that no site on this server names reaches this app over plain HTTP, with no
            redirect to HTTPS and no certificate. Keep Cloudflare&apos;s proxy in front of those hostnames, with SSL/TLS set to Flexible.
          </>
        ) : (
          <>
            <b className="text-foreground">Off.</b> Only the domains above reach this app.
          </>
        )}
      </p>
      <div>
        <SubmitButton pending={on ? "Turning off…" : "Turning on…"} variant={on ? "secondary" : undefined} className="w-auto px-4">
          {on ? "Stop answering other hostnames" : "Answer other hostnames"}
        </SubmitButton>
      </div>
      <FormError message={state.error} />
    </form>
  );
}
