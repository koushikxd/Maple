import { AuthForm } from "./auth-form";
import { BrandPanel } from "./brand-panel";

export const AuthLayout = () => (
  <main className="grid min-h-svh w-full lg:grid-cols-2">
    <BrandPanel />
    <section className="flex items-center justify-center bg-neutral-950 px-6 py-12">
      <AuthForm />
    </section>
  </main>
);
