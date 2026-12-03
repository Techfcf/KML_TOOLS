/** Loads a classic <script> and resolves when it has run. */
export function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = false;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Could not load: ${src}`));
    document.body.appendChild(s);
  });
}

export async function loadScriptsInOrder(srcs: string[]): Promise<void> {
  for (const src of srcs) await loadScript(src);
}
