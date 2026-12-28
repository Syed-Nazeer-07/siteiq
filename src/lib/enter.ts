/**
 * A full page load, for when who is signed in has just changed. The router keeps
 * pages it loaded ahead of time, including "go to sign-in" for a signed-out
 * visitor, and following that after signing in left a blank screen.
 */
export function enter(path: string): void {
  window.location.replace(path);
}
