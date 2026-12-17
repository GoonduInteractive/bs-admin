import { Fragment } from "react";

/**
 * Item names, comma-separated, each kept whole: a line breaks between names,
 * never inside one ("Vol. 1, Ch. 1" stays together, and so does "Soma Tee ×2").
 */
export function ItemNames({ names }: { names: readonly string[] }) {
  return names.map((name, i) => (
    <Fragment key={i}>
      {i > 0 && ", "}
      <span className="whitespace-nowrap">{name}</span>
    </Fragment>
  ));
}
