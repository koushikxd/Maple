const Page = () => (
  <section className="grid w-full gap-6">
    <header className="grid gap-1">
      <h1 className="font-heading font-semibold text-2xl tracking-tight">
        Settings
      </h1>
      <p className="text-muted-foreground text-sm">
        Connections and credentials for this project.
      </p>
    </header>
    <p className="text-muted-foreground text-sm">
      Connection &amp; secret management UI lands here — wired via{" "}
      <code className="font-mono text-xs">useConnections</code> /{" "}
      <code className="font-mono text-xs">useSetSecret</code> from{" "}
      <code className="font-mono text-xs">@/lib/api</code>.
    </p>
  </section>
);

export default Page;
