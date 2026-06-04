import { Overview } from "@/components/dashboard/overview";
import { UploadCard } from "@/components/upload/card";

const Page = () => (
  <section className="grid w-full gap-6">
    <header className="grid gap-1">
      <h1 className="font-heading font-semibold text-2xl tracking-tight">
        Dashboard
      </h1>
      <p className="text-muted-foreground text-sm">
        Recent runs, open findings, latency trend.
      </p>
    </header>
    <Overview />
    <UploadCard />
  </section>
);

export default Page;
