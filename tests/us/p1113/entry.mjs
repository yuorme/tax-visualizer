// Playwright fill stops at input. Finish the edit as a user would before reading results.
export async function complete(control, value) {
  await control.fill(String(value));
  await control.blur();
}
