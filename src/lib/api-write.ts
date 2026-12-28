export const DATA_CHANGED = "siteiq:data-changed";

/**
 * fetch for requests that change data. Visited pages are kept for a short while,
 * so the shell has to be told to drop them.
 */
export async function apiWrite(input: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } finally {
    window.dispatchEvent(new Event(DATA_CHANGED));
  }
}
