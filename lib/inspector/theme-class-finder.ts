import { getClassString } from "./class-utils";
import { THEME_CLASS_REGEX } from "./theme-class-regex";

export const findThemeClasses = (
  target: HTMLElement,
  rootElement: HTMLElement
): { element: HTMLElement; matches: string[] } | null => {
  let current: HTMLElement | null = target;

  while (current && current !== rootElement) {
    const cls = getClassString(current);
    const classNames = cls.split(/\s+/).filter(Boolean);
    const matches = Array.from(
      new Set(classNames.filter((className) => THEME_CLASS_REGEX.test(className)))
    );

    if (matches.length > 0) {
      return { element: current, matches };
    }

    current = current.parentElement as HTMLElement | null;
  }

  return null;
};
