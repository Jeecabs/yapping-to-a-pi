// Choosing keys. They're all yours to change, so the page lets you.

import { $$, comboLabels, defined, isTouch, recordKeys } from "./listen.js";

/** What the app starts with. */
const DEFAULTS = { fn: ["fn"], "fn+space": ["fn", "space"], "control+fn": ["control", "fn"], esc: ["esc"] };

/** `onShow` gets the names of whatever should be on the big key, and `onChange` hears once something's been picked. */
export function chooseKeys({ holdKey, onShow, onChange }) {
  let stopRecording = null;
  let holdLabels = DEFAULTS.fn;
  for (const button of $$("[data-bind]")) {
    const name = button.getAttribute("aria-label");
    let labels = defined(DEFAULTS[button.dataset.default], "a default shortcut");
    const show = (shown) => {
      button.replaceChildren(...shown.map((label) => Object.assign(document.createElement("kbd"), { textContent: label })));
      button.setAttribute("aria-label", `${name}: ${shown.join(" and ")}${isTouch ? "" : ". change it"}`);
    };
    show(labels);
    // There's nothing to press on a phone.
    button.disabled = isTouch;
    button.addEventListener("click", () => {
      stopRecording?.();
      button.dataset.listening = "";
      show(["any key"]);
      stopRecording = recordKeys({
        onChange: (held) => { show(held); onShow(held); },
        onDone: (binding) => {
          stopRecording = null;
          delete button.dataset.listening;
          if (binding) {
            labels = comboLabels(binding);
            if (button.dataset.bind === "hold") {
              holdKey.hold = binding;
              holdLabels = labels;
              for (const label of $$("[data-hold-label]")) label.textContent = labels.join(" ");
            }
            if (button.dataset.bind === "cancel") holdKey.cancel = binding;
            onChange();
          }
          onShow(holdLabels);
          show(labels);
        },
      });
    });
  }
}
