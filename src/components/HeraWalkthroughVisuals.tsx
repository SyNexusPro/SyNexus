import type { HeraWalkVisual } from "../config/heraWalkthrough";

type Props = { visual: HeraWalkVisual };

/** Scene art for the walkthrough — charts and diagrams, not stock photos. */
export function HeraWalkthroughVisuals({ visual }: Props) {
  switch (visual) {
    case "arrival":
      return (
        <svg className="hera-walk__art" viewBox="0 0 640 360" role="img" aria-label="Hera arriving">
          <defs>
            <radialGradient id="hw-glow" cx="50%" cy="45%" r="55%">
              <stop offset="0%" stopColor="rgba(139, 0, 255, 0.36)" />
              <stop offset="100%" stopColor="rgba(139, 0, 255, 0)" />
            </radialGradient>
          </defs>
          <rect width="640" height="360" fill="#000000" />
          <ellipse cx="320" cy="170" rx="220" ry="120" fill="url(#hw-glow)" />
          <circle cx="320" cy="150" r="54" fill="#08080c" stroke="#8B00FF" strokeWidth="2" />
          <path d="M292 148c8-18 48-18 56 0" fill="none" stroke="#FFFFFF" strokeWidth="3" />
          <circle cx="304" cy="142" r="4" fill="#8B00FF" />
          <circle cx="336" cy="142" r="4" fill="#8B00FF" />
          <text x="320" y="280" textAnchor="middle" fill="#FFFFFF" fontSize="22" fontWeight="700" letterSpacing="2">
            HERA
          </text>
        </svg>
      );
    case "map":
      return (
        <svg className="hera-walk__art" viewBox="0 0 640 360" role="img" aria-label="SyNexus map">
          <rect width="640" height="360" fill="#000000" />
          {[
            [120, 120, "Scan"],
            [320, 90, "Hera"],
            [520, 120, "Markets"],
            [180, 250, "Wallet"],
            [460, 250, "Shield"],
          ].map(([x, y, label]) => (
            <g key={String(label)}>
              <circle cx={x as number} cy={y as number} r="36" fill="#08080c" stroke="#8B00FF" strokeWidth="1.5" />
              <text x={x as number} y={(y as number) + 5} textAnchor="middle" fill="#FFFFFF" fontSize="13">
                {label as string}
              </text>
            </g>
          ))}
          <path
            d="M156 120 L284 96 M356 96 L484 120 M150 156 L190 214 M470 156 L440 214 M216 250 L424 250"
            fill="none"
            stroke="rgba(139, 0, 255, 0.55)"
            strokeWidth="2"
          />
        </svg>
      );
    case "scanChart":
      return (
        <svg className="hera-walk__art" viewBox="0 0 640 360" role="img" aria-label="Scan chart">
          <rect width="640" height="360" fill="#000000" />
          <text x="40" y="42" fill="#C0C0C0" fontSize="14">
            SYNSCAN · LIVE SAMPLE
          </text>
          <polyline
            fill="none"
            stroke="#8B00FF"
            strokeWidth="3"
            points="40,260 90,240 140,250 190,180 240,200 290,140 340,160 390,110 440,130 490,90 540,120 600,70"
          />
          <polyline
            fill="none"
            stroke="rgba(255, 64, 92, 0.72)"
            strokeWidth="2"
            strokeDasharray="6 4"
            points="40,200 600,200"
          />
          <rect x="420" y="40" width="180" height="86" rx="12" fill="#08080c" stroke="rgba(139, 0, 255, 0.55)" />
          <text x="440" y="72" fill="#FFFFFF" fontSize="18" fontWeight="700">
            Looks okay
          </text>
          <text x="440" y="98" fill="#C0C0C0" fontSize="13">
            Liq live · Vol elevated
          </text>
        </svg>
      );
    case "risk":
      return (
        <svg className="hera-walk__art" viewBox="0 0 640 360" role="img" aria-label="Risk balance">
          <rect width="640" height="360" fill="#000000" />
          {[
            [80, 40, "#22c55e", "Low"],
            [180, 55, "#8B00FF", "Elevated"],
            [300, 70, "#ffb020", "High"],
            [430, 50, "#ff405c", "Critical"],
            [540, 35, "#C0C0C0", "N/A"],
          ].map(([x, h, color, label]) => (
            <g key={String(label)}>
              <rect x={x as number} y={280 - (h as number) * 2} width="48" height={(h as number) * 2} fill={color as string} rx="6" />
              <text x={(x as number) + 24} y="310" textAnchor="middle" fill="#C0C0C0" fontSize="12">
                {label as string}
              </text>
            </g>
          ))}
        </svg>
      );
    case "heraTalk":
      return (
        <svg className="hera-walk__art" viewBox="0 0 640 360" role="img" aria-label="Voice waveform">
          <rect width="640" height="360" fill="#000000" />
          {Array.from({ length: 48 }, (_, i) => {
            const h = 20 + Math.abs(Math.sin(i * 0.45)) * 90 + (i % 5) * 6;
            return (
              <rect
                key={i}
                x={40 + i * 12}
                y={180 - h / 2}
                width="6"
                height={h}
                rx="3"
                fill={i % 3 === 0 ? "#8B00FF" : "rgba(139, 0, 255, 0.45)"}
              />
            );
          })}
          <text x="320" y="320" textAnchor="middle" fill="#FFFFFF" fontSize="16">
            “Hera — check this mint for me.”
          </text>
        </svg>
      );
    case "markets":
      return (
        <svg className="hera-walk__art" viewBox="0 0 640 360" role="img" aria-label="Market movers">
          <rect width="640" height="360" fill="#000000" />
          {[
            ["SOL", "+4.2%", 1],
            ["BONK", "+12%", 2],
            ["JUP", "-1.4%", 3],
            ["WIF", "+6.1%", 4],
          ].map(([sym, chg, row], idx) => (
            <g key={sym}>
              <rect x="60" y={50 + idx * 70} width="520" height="54" rx="12" fill="#08080c" stroke="rgba(139, 0, 255, 0.35)" />
              <text x="90" y={84 + idx * 70} fill="#FFFFFF" fontSize="20" fontWeight="700">
                {sym}
              </text>
              <text
                x="520"
                y={84 + idx * 70}
                textAnchor="end"
                fill={String(chg).startsWith("-") ? "#ff405c" : "#22c55e"}
                fontSize="20"
              >
                {chg}
              </text>
              <text x="200" y={84 + idx * 70} fill="#C0C0C0" fontSize="13">
                mover #{row}
              </text>
            </g>
          ))}
        </svg>
      );
    case "wallet":
      return (
        <svg className="hera-walk__art" viewBox="0 0 640 360" role="img" aria-label="Wallet boundary">
          <rect width="640" height="360" fill="#000000" />
          <rect x="70" y="80" width="220" height="200" rx="18" fill="#08080c" stroke="#8B00FF" />
          <text x="180" y="130" textAnchor="middle" fill="#8B00FF" fontSize="16" fontWeight="700">
            SyNexus
          </text>
          <text x="180" y="170" textAnchor="middle" fill="#FFFFFF" fontSize="14">
            Intelligence
          </text>
          <text x="180" y="200" textAnchor="middle" fill="#C0C0C0" fontSize="13">
            Reads · Alerts · Hera
          </text>
          <rect x="350" y="80" width="220" height="200" rx="18" fill="#08080c" stroke="rgba(192, 192, 192, 0.55)" />
          <text x="460" y="130" textAnchor="middle" fill="#FFFFFF" fontSize="16" fontWeight="700">
            Your wallet
          </text>
          <text x="460" y="170" textAnchor="middle" fill="#FFFFFF" fontSize="14">
            Custody
          </text>
          <text x="460" y="200" textAnchor="middle" fill="#C0C0C0" fontSize="13">
            You approve every tx
          </text>
          <path d="M290 180 H350" stroke="#8B00FF" strokeWidth="2" strokeDasharray="4 4" />
        </svg>
      );
    case "security":
      return (
        <svg className="hera-walk__art" viewBox="0 0 640 360" role="img" aria-label="Security shield">
          <rect width="640" height="360" fill="#000000" />
          <path
            d="M320 50 L470 110 V200 C470 270 400 310 320 330 C240 310 170 270 170 200 V110 Z"
            fill="#08080c"
            stroke="#8B00FF"
            strokeWidth="3"
          />
          <text x="320" y="180" textAnchor="middle" fill="#FFFFFF" fontSize="18" fontWeight="700">
            SENTINEL
          </text>
          <text x="320" y="210" textAnchor="middle" fill="#C0C0C0" fontSize="13">
            Aegis · Pulse · Leviathan · Cipher · Helix
          </text>
        </svg>
      );
    case "membership":
      return (
        <svg className="hera-walk__art" viewBox="0 0 640 360" role="img" aria-label="Membership tiers">
          <rect width="640" height="360" fill="#000000" />
          <rect x="70" y="90" width="230" height="180" rx="16" fill="#08080c" stroke="rgba(139, 0, 255, 0.45)" />
          <text x="185" y="140" textAnchor="middle" fill="#C0C0C0" fontSize="14" fontWeight="700">
            NEXT LEVEL
          </text>
          <text x="185" y="180" textAnchor="middle" fill="#FFFFFF" fontSize="22" fontWeight="700">
            $10 / mo
          </text>
          <text x="185" y="220" textAnchor="middle" fill="#C0C0C0" fontSize="13">
            Full cockpit · Priority access
          </text>
          <rect x="340" y="70" width="230" height="220" rx="16" fill="#08080c" stroke="#8B00FF" strokeWidth="2" />
          <text x="455" y="120" textAnchor="middle" fill="#8B00FF" fontSize="14" fontWeight="700">
            PANTHEON
          </text>
          <text x="455" y="165" textAnchor="middle" fill="#FFFFFF" fontSize="22" fontWeight="700">
            $20 / mo
          </text>
          <text x="455" y="210" textAnchor="middle" fill="#C0C0C0" fontSize="13">
            Zero fees · Full social · Hera
          </text>
        </svg>
      );
    case "community":
      return (
        <svg className="hera-walk__art" viewBox="0 0 640 360" role="img" aria-label="The Wire">
          <rect width="640" height="360" fill="#000000" />
          {[0, 1, 2].map((i) => (
            <rect key={i} x={60 + i * 180} y="80" width="150" height="200" rx="14" fill="#08080c" stroke="rgba(139, 0, 255, 0.45)" />
          ))}
          <text x="135" y="160" textAnchor="middle" fill="#FFFFFF" fontSize="15" fontWeight="600">
            Stories
          </text>
          <text x="315" y="160" textAnchor="middle" fill="#FFFFFF" fontSize="15" fontWeight="600">
            The Wire
          </text>
          <text x="495" y="160" textAnchor="middle" fill="#FFFFFF" fontSize="15" fontWeight="600">
            Shield
          </text>
          <text x="320" y="320" textAnchor="middle" fill="#C0C0C0" fontSize="13">
            Community with screening underneath
          </text>
        </svg>
      );
    case "automation":
      return (
        <svg className="hera-walk__art" viewBox="0 0 640 360" role="img" aria-label="Paper practice">
          <rect width="640" height="360" fill="#000000" />
          <polyline
            fill="none"
            stroke="#8B00FF"
            strokeWidth="3"
            points="60,280 120,240 180,250 240,190 300,210 360,150 420,170 480,130 540,140 600,100"
          />
          <text x="60" y="50" fill="#C0C0C0" fontSize="14" fontWeight="700">
            ALEXIS · PAPER ONLY
          </text>
          <text x="60" y="80" fill="#FFFFFF" fontSize="18">
            Practice loops. No real funds.
          </text>
        </svg>
      );
    case "close":
    default:
      return (
        <svg className="hera-walk__art" viewBox="0 0 640 360" role="img" aria-label="Ready">
          <rect width="640" height="360" fill="#000000" />
          <circle cx="320" cy="150" r="70" fill="none" stroke="#8B00FF" strokeWidth="3" />
          <path d="M290 150 L310 170 L355 125" fill="none" stroke="#8B00FF" strokeWidth="6" strokeLinecap="round" />
          <text x="320" y="270" textAnchor="middle" fill="#FFFFFF" fontSize="22" fontWeight="700">
            You&apos;re set
          </text>
          <text x="320" y="300" textAnchor="middle" fill="#C0C0C0" fontSize="14">
            Scan · Ask Hera · Decide
          </text>
        </svg>
      );
  }
}
