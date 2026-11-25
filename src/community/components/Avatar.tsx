export function Avatar({ name, src }: { name: string; src: string | null }) {
  if (src) return <img className="cx-avatar" src={src} alt="" loading="lazy" />;
  return (
    <span className="cx-avatar cx-avatar--initial" aria-hidden>
      {name.trim().charAt(0).toUpperCase() || "S"}
    </span>
  );
}
