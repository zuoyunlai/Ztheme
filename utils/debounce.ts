export function debounce<TArgs extends unknown[]>(
  fn: (...args: TArgs) => void,
  delay: number
): ((...args: TArgs) => void) & { cancel: () => void } {
  let timeoutId: NodeJS.Timeout;

  const debounced = (...args: TArgs) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => {
      fn(...args);
    }, delay);
  };

  return Object.assign(debounced, {
    cancel: () => {
      clearTimeout(timeoutId);
    },
  });
}
