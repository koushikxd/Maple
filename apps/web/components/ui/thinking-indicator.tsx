import type * as React from "react";
import { cn } from "@/lib/utils";

type ThinkingIndicatorProps = React.SVGProps<SVGSVGElement> & {
  color?: string;
};

export function ThinkingIndicator({
  className,
  color = "#4E7D46",
  ...props
}: ThinkingIndicatorProps) {
  return (
    <svg
      className={cn("h-6 w-6", className)}
      viewBox="0 0 92 92"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <defs>
        <filter height="300%" id="hdr-glow" width="300%" x="-100%" y="-100%">
          <feGaussianBlur
            in="SourceGraphic"
            result="blur1"
            stdDeviation="1.8"
          />
          <feGaussianBlur
            in="SourceGraphic"
            result="blur2"
            stdDeviation="4.8"
          />
          <feGaussianBlur
            in="SourceGraphic"
            result="blur3"
            stdDeviation="9.0"
          />
          <feComponentTransfer in="blur1" result="glow1">
            <feFuncA slope="0.48" type="linear" />
          </feComponentTransfer>
          <feComponentTransfer in="blur2" result="glow2">
            <feFuncA slope="0.30" type="linear" />
          </feComponentTransfer>
          <feComponentTransfer in="blur3" result="glow3">
            <feFuncA slope="0.18" type="linear" />
          </feComponentTransfer>
          <feMerge>
            <feMergeNode in="glow3" />
            <feMergeNode in="glow2" />
            <feMergeNode in="glow1" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Off cells */}
      <g fill={color} opacity="0.15">
        <rect height="20" rx="2" width="20" x="0" y="0" />
        <rect height="20" rx="2" width="20" x="24" y="0" />
        <rect height="20" rx="2" width="20" x="48" y="0" />
        <rect height="20" rx="2" width="20" x="72" y="0" />
        <rect height="20" rx="2" width="20" x="0" y="24" />
        <rect height="20" rx="2" width="20" x="24" y="24" />
        <rect height="20" rx="2" width="20" x="48" y="24" />
        <rect height="20" rx="2" width="20" x="72" y="24" />
        <rect height="20" rx="2" width="20" x="0" y="48" />
        <rect height="20" rx="2" width="20" x="24" y="48" />
        <rect height="20" rx="2" width="20" x="48" y="48" />
        <rect height="20" rx="2" width="20" x="72" y="48" />
        <rect height="20" rx="2" width="20" x="0" y="72" />
        <rect height="20" rx="2" width="20" x="24" y="72" />
        <rect height="20" rx="2" width="20" x="48" y="72" />
        <rect height="20" rx="2" width="20" x="72" y="72" />
      </g>

      {/* On cells with animation */}
      <g fill={color} filter="url(#hdr-glow)">
        <rect height="20" rx="2" width="20" x="0" y="0">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="0.500;0.371;0.250;0.146;0.067;0.017;0.000;0.017;0.067;0.146;0.250;0.371;0.500;0.629;0.750;0.854;0.933;0.983;1.000;0.983;0.933;0.854;0.750;0.629"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="24" y="0">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="0.859;0.756;0.636;0.507;0.378;0.256;0.152;0.071;0.019;0.000;0.015;0.063;0.141;0.244;0.364;0.493;0.622;0.744;0.848;0.929;0.981;1.000;0.985;0.937"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="48" y="0">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="1.000;0.987;0.940;0.864;0.763;0.643;0.515;0.385;0.263;0.157;0.074;0.021;0.000;0.013;0.060;0.136;0.237;0.357;0.485;0.615;0.737;0.843;0.926;0.979"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="72" y="0">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="0.838;0.922;0.977;1.000;0.988;0.944;0.869;0.769;0.650;0.522;0.392;0.269;0.162;0.078;0.023;0.000;0.012;0.056;0.131;0.231;0.350;0.478;0.608;0.731"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="0" y="24">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="0.859;0.756;0.636;0.507;0.378;0.256;0.152;0.071;0.019;0.000;0.015;0.063;0.141;0.244;0.364;0.493;0.622;0.744;0.848;0.929;0.981;1.000;0.985;0.937"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="24" y="24">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="1.000;0.987;0.940;0.864;0.763;0.643;0.515;0.385;0.263;0.157;0.074;0.021;0.000;0.013;0.060;0.136;0.237;0.357;0.485;0.615;0.737;0.843;0.926;0.979"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="48" y="24">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="0.838;0.922;0.977;1.000;0.988;0.944;0.869;0.769;0.650;0.522;0.392;0.269;0.162;0.078;0.023;0.000;0.012;0.056;0.131;0.231;0.350;0.478;0.608;0.731"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="72" y="24">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="0.471;0.601;0.724;0.832;0.918;0.975;0.999;0.990;0.947;0.874;0.775;0.657;0.529;0.399;0.276;0.168;0.082;0.025;0.001;0.010;0.053;0.126;0.225;0.343"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="0" y="48">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="1.000;0.987;0.940;0.864;0.763;0.643;0.515;0.385;0.263;0.157;0.074;0.021;0.000;0.013;0.060;0.136;0.237;0.357;0.485;0.615;0.737;0.843;0.926;0.979"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="24" y="48">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="0.838;0.922;0.977;1.000;0.988;0.944;0.869;0.769;0.650;0.522;0.392;0.269;0.162;0.078;0.023;0.000;0.012;0.056;0.131;0.231;0.350;0.478;0.608;0.731"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="48" y="48">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="0.471;0.601;0.724;0.832;0.918;0.975;0.999;0.990;0.947;0.874;0.775;0.657;0.529;0.399;0.276;0.168;0.082;0.025;0.001;0.010;0.053;0.126;0.225;0.343"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="72" y="48">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="0.122;0.219;0.336;0.464;0.594;0.718;0.827;0.914;0.972;0.999;0.991;0.950;0.878;0.781;0.664;0.536;0.406;0.282;0.173;0.086;0.028;0.001;0.009;0.050"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="0" y="72">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="0.838;0.922;0.977;1.000;0.988;0.944;0.869;0.769;0.650;0.522;0.392;0.269;0.162;0.078;0.023;0.000;0.012;0.056;0.131;0.231;0.350;0.478;0.608;0.731"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="24" y="72">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="0.471;0.601;0.724;0.832;0.918;0.975;0.999;0.990;0.947;0.874;0.775;0.657;0.529;0.399;0.276;0.168;0.082;0.025;0.001;0.010;0.053;0.126;0.225;0.343"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="48" y="72">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="0.122;0.219;0.336;0.464;0.594;0.718;0.827;0.914;0.972;0.999;0.991;0.950;0.878;0.781;0.664;0.536;0.406;0.282;0.173;0.086;0.028;0.001;0.009;0.050"
          />
        </rect>
        <rect height="20" rx="2" width="20" x="72" y="72">
          <animate
            attributeName="opacity"
            dur="1.200s"
            repeatCount="indefinite"
            values="0.002;0.008;0.047;0.117;0.213;0.329;0.456;0.587;0.711;0.821;0.909;0.970;0.998;0.992;0.953;0.883;0.787;0.671;0.544;0.413;0.289;0.179;0.091;0.030"
          />
        </rect>
      </g>
    </svg>
  );
}
