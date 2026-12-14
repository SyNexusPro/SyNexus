/**
 * Official Titan AI brand signature — reusable SVG mark.
 * TITAN AI · ultraviolet gradient · thin divider · INTELLIGENCE BEYOND LIMITS
 * Black background surfaces only. Do not retint SyNexus hero artwork.
 */

export type TitanAiBrandSignatureSize = "hero" | "panel" | "auth" | "footer" | "compact";

type TitanAiBrandSignatureProps = {
  className?: string;
  size?: TitanAiBrandSignatureSize;
  /** Accessible label; decorative usage should pass empty string and aria-hidden via role. */
  title?: string;
};

const VIEW = { w: 720, h: 168 };

export function TitanAiBrandSignature({
  className = "",
  size = "panel",
  title = "Titan AI — Intelligence Beyond Limits",
}: TitanAiBrandSignatureProps) {
  const gradientId = `titan-ai-uv-${size}`;
  const classes = ["titan-ai-brand", `titan-ai-brand--${size}`, className].filter(Boolean).join(" ");

  return (
    <figure className={classes} data-testid="titan-ai-brand-signature" data-size={size}>
      <svg
        className="titan-ai-brand__svg"
        viewBox={`0 0 ${VIEW.w} ${VIEW.h}`}
        role="img"
        aria-label={title || undefined}
        aria-hidden={title ? undefined : true}
        focusable="false"
      >
        <title>{title}</title>
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#C4A0FF" />
            <stop offset="42%" stopColor="#8B00FF" />
            <stop offset="100%" stopColor="#4B0082" />
          </linearGradient>
        </defs>
        <text
          className="titan-ai-brand__wordmark"
          x={VIEW.w / 2}
          y={78}
          textAnchor="middle"
          fill={`url(#${gradientId})`}
        >
          TITAN AI
        </text>
        <line
          className="titan-ai-brand__divider"
          x1={140}
          y1={98}
          x2={580}
          y2={98}
          stroke="#8B00FF"
          strokeWidth={1.5}
          strokeLinecap="round"
        />
        <text
          className="titan-ai-brand__slogan"
          x={VIEW.w / 2}
          y={138}
          textAnchor="middle"
          fill="#FFFFFF"
        >
          INTELLIGENCE BEYOND LIMITS
        </text>
      </svg>
    </figure>
  );
}

export const TITAN_AI_BRAND_NAME = "Titan AI";
export const TITAN_AI_BRAND_SLOGAN = "INTELLIGENCE BEYOND LIMITS";
export const TITAN_AI_BRAND_LINE = "Titan AI — Intelligence Beyond Limits";
