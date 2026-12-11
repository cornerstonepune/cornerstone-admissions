// The Cornerstone logo, one of the four official files drawn exactly as given (ported from design/platform/components/brand-mark.tsx;
// files copied byte for byte to public/brand). Never recoloured, stretched or shadowed. The bar is white (ADR 0048): the
// colour lockup, and on a phone (700 px or less) the mark alone.
const F = (name: string) => `/brand/Cornerstone-logo-${name}.svg`;

export const BRAND_NAME = "Cornerstone Admissions";

export function BrandMark() {
  return (
    <picture data-brand-mark className="block leading-none">
      <source media="(max-width: 700px)" srcSet={F("mark")} />
      {/* a vector, drawn as it is: never resized by the server */}
      <img src={F("lockup-colour")} alt={BRAND_NAME} className="h-[var(--space-6)] w-auto wide:h-[calc(var(--space-6)+var(--space-1))]" />
    </picture>
  );
}
