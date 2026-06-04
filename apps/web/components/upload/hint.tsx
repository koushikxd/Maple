import { ACCEPTED_EXTENSIONS } from "./schema";

export const UploadHint = () => (
  <ul className="grid gap-1 text-muted-foreground text-xs">
    <li>
      <span className="font-medium text-foreground">Formats:</span>{" "}
      {ACCEPTED_EXTENSIONS.join(", ")} from k6, JMeter, or Gatling runs.
    </li>
    <li>
      <span className="font-medium text-foreground">Size cap:</span> 250 MB per
      artifact.
    </li>
    <li>
      <span className="font-medium text-foreground">Privacy:</span> strip IPs,
      headers, and tokens before upload.
    </li>
  </ul>
);
