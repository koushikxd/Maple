import Image from "next/image";

export const BrandPanel = () => (
  <div className="relative hidden h-full w-full p-2 lg:block">
    <div className="relative h-full w-full overflow-hidden rounded-sm">
      <Image
        alt=""
        aria-hidden
        className="object-cover"
        fill
        priority
        sizes="50vw"
        src="/auth.jpeg"
      />
      <div className="absolute top-6 left-6 flex items-center gap-3">
        <span className="flex aspect-square size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg shadow-md">
          <Image
            alt="Maple Logo"
            className="size-full object-cover"
            height={128}
            loading="eager"
            src="/logo.jpeg"
            width={128}
          />
        </span>
        <span className="font-heading font-semibold text-lg text-white drop-shadow-md">
          Maple
        </span>
      </div>
    </div>
  </div>
);
