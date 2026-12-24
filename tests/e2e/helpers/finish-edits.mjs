/**
 * Playwright's fill() types without leaving the box. The US editor counts text only once the visitor leaves the box
 * or presses Enter (#1165), so these specs leave it after every fill.
 */
export function finishEdits(page) {
  const locator = Object.getPrototypeOf(page.locator("body"));
  if (!locator.typeOnly) {
    locator.typeOnly = locator.fill;
    locator.fill = async function (...args) {
      await this.typeOnly(...args);
      await this.blur();
    };
  }
  page.fill = (selector, ...args) => page.locator(selector).fill(...args);
}
