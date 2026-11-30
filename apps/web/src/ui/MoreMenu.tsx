// The top bar's "More" menu, used below desktop width (iPad and smaller) so the bar stays one
// row. A <details> element: keyboard and screen readers get it for free. It closes on choosing
// an item, on a tap or click outside, and on Escape.
import { useEffect, useRef, type ReactNode } from "react";

export function MoreMenu({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const d = ref.current;
      if (d?.open && !d.contains(e.target as Node)) d.open = false;
    };
    const escape = (e: KeyboardEvent) => {
      const d = ref.current;
      if (e.key === "Escape" && d?.open) {
        d.open = false;
        d.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  const close = () => {
    if (ref.current) ref.current.open = false;
  };
  return (
    <details ref={ref} className="topbar-more">
      <summary className="btn">More</summary>
      <div
        className="more-sheet"
        onClick={(e) => (e.target as HTMLElement).closest("button") && close()}
        onChange={close} /* a file was chosen to import */
      >
        {children}
      </div>
    </details>
  );
}
