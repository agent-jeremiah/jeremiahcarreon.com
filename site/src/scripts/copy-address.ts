// Wires each "Copy address" button. The words come from the library, so
// a test can check them without a browser.

import { copyAddress, LABEL, SHOWN_FOR } from "../lib/copy-address";

for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-copy-address]",
)) {
  const said =
    button.parentElement?.querySelector<HTMLElement>("[data-copy-said]");
  const address = button.dataset.copyAddress ?? "";
  let timer: number | undefined;
  button.addEventListener("click", () => {
    void copyAddress(address, navigator.clipboard).then((result) => {
      button.textContent = result.label;
      if (said) {
        // Emptied first, so a second press is read out again.
        said.textContent = "";
        window.setTimeout(() => {
          said.textContent = result.said;
        }, 50);
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        button.textContent = LABEL;
      }, SHOWN_FOR);
    });
  });
  button.classList.add("ready");
}
