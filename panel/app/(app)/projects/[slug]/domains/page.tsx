import { notFound } from "next/navigation";
import { serverIp } from "@/lib/servers";
import { restoreFreeDomainAction } from "@/app/actions/domains";
import { AddDomainForm, CatchAllForm } from "@/components/domains";
import { DomainRow } from "@/components/domain-row";
import { RefreshEvery } from "@/components/refresh";
import { CARD, KeyValues, Notice, PageHeader, SettingsRow } from "@/components/page";
import { Button } from "@/components/ui";
import { boxConfig, freeHost } from "@/lib/box";
import { canRemove, listDomains } from "@/lib/domains";
import { getProjectBySlug } from "@/lib/projects";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return { title: `${(await params).slug} domains` };
}

export default async function DomainsPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireUser();
  const project = getProjectBySlug((await params).slug);
  if (!project) notFound();
  const domains = listDomains(project.id);
  const box = boxConfig();
  const pending = domains.filter((d) => d.status === "pending");

  return (
    <>
      <PageHeader title={project.slug} crumb="Domains" meta="Verified through public DNS before going live" />
      {/* The monitor re-checks pending domains; the page shows the news without a reload. */}
      {pending.length > 0 && <RefreshEvery seconds={20} />}
      {pending.length > 0 && <Notice lead="Needs attention">{pending.map((d) => d.host).join(", ")} {pending.length === 1 ? "is" : "are"} waiting for DNS. Add the record shown below at your DNS provider.</Notice>}
      <SettingsRow title="Add a domain" description="Point it at this server first. We check public DNS, so visitors never land on a broken site.">
        <AddDomainForm slug={project.slug} />
      </SettingsRow>
      <section className={CARD} data-testid="domain-list">
        {domains.map((d) => (
          <DomainRow key={d.id} d={d} serverIp={serverIp(project.serverId)} removable={canRemove(d)} />
        ))}
        {!domains.some((d) => d.role === "free") && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-3.5 py-3.5 text-[12px] text-muted" data-testid="free-off">
            <span>
              The free address <code className="font-mono text-[13px] text-foreground">{freeHost(project.slug, box)}</code> is off.
            </span>
            <form action={restoreFreeDomainAction}>
              <input type="hidden" name="slug" value={project.slug} />
              <Button type="submit" variant="secondary" size="sm">
                Add it back
              </Button>
            </form>
          </div>
        )}
      </section>
      {project.runtime.kind === "node" && (
        <SettingsRow
          title="Other hostnames"
          description="For link domains and Cloudflare for SaaS: custom hostnames your customers point at you, which you can't list one by one. One app per server."
          id="other-hostnames"
        >
          <CatchAllForm slug={project.slug} on={project.catchAll} />
        </SettingsRow>
      )}
      <SettingsRow title="How it works">
        <KeyValues
          inset
          items={[
            ["DNS check", "Cloudflare and Google public DNS must both point here"],
            ["Certificates", "Let's Encrypt, issued in under a minute and renewed automatically"],
            ["Redirects", "www goes to the domain with a 301, keeping the path"],
            ["Free address", "Removable once one of your own domains is live; you can add it back"],
          ]}
        />
      </SettingsRow>
    </>
  );
}
