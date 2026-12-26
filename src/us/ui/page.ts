// The US view as index.html uses it: the household form and results, with the California–province card below.
import { readUsDraft } from "../../ui/country/us-scenario.ts";
import { qs } from "../../ui/dom.ts";
import { pairView } from "./pair/view.ts";
import { connectShell, type Shell } from "./shell.ts";
import { acceptDraft, linkedDraft, savedDraft, type WageDraft } from "./wages/draft.ts";
import { wageEditor } from "./wages/editor.ts";

/** `link` is the fragment of the link that opened the page, if it was a US one. */
export function openUs(panel: HTMLElement, shell: Shell, link: string | null) {
  connectShell(shell);
  const linked = link === null ? null : readUsDraft(new URLSearchParams(link.slice(1)));
  let draft: WageDraft | null = linked && link !== null ? linkedDraft(linked, link) : null;
  let editor: ReturnType<typeof wageEditor> | undefined;
  /** The California–province tab. It has a worker of its own, so it starts when it is first opened. */
  let pair: ReturnType<typeof pairView> | undefined;
  let pairOpen = false;

  return {
    /** False when the link's household can't be used. */
    linkRead: link === null || linked !== null,
    show() {
      draft ??= savedDraft();
      editor ??= wageEditor(
        panel,
        (edited, hash) => {
          draft = edited;
          try {
            localStorage.setItem("taxcmp-us", JSON.stringify(edited));
          } catch {}
          shell.updateAddress(hash);
          if (pairOpen) pair?.update(edited.scenario);
        },
        () => pair?.stale(),
        open => {
          pairOpen = open;
          if (!open || !editor || !draft) return;
          pair ??= pairView(qs(panel, "#us-pair"), editor.landed);
          pair.update(draft.scenario);
        },
      );
      editor.restore(draft);
    },
    suspend() {
      editor?.suspend();
      pair?.suspend();
    },
    shareHash() {
      editor?.flushPay();
      return draft ? acceptDraft(draft).hash : null;
    },
    get unfinished() {
      return editor?.unfinished ?? false;
    },
  };
}
export type UsPage = ReturnType<typeof openUs>;
