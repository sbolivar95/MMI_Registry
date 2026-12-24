type BrandSize = "start" | "patient" | "admin" | "print" | "chart";

export function BrandMark({ size = "patient" }: { size?: BrandSize }) {
  return (
    <img
      className={`brand-mark brand-mark-${size}`}
      src="/mmi-logo.png"
      width={1500}
      height={600}
      alt="Medical Ministry International"
    />
  );
}
