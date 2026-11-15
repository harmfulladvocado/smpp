import { browser } from "../common/utils.js";

let cachedNotes: Record<string, string> | null = null;

export async function getTaskNotes(): Promise<Record<string, string>> {
  if (cachedNotes) return cachedNotes;
  try {
    const res = await browser.runtime.sendMessage({ action: "getTaskNotes" });
    if (res && typeof res === "object") {
      cachedNotes = res;
      return cachedNotes!;
    }
  } catch {}
  try {
    const data = await browser.storage?.local?.get("taskNotes");
    if (data?.taskNotes) {
      cachedNotes = data.taskNotes;
      return cachedNotes!;
    }
  } catch {}
  cachedNotes = {};
  return cachedNotes;
}

export async function saveTaskNote(id: string, text: string): Promise<void> {
  const notes = await getTaskNotes();
  const trimmed = text.trim();
  if (trimmed) {
    notes[id] = trimmed;
  } else {
    delete notes[id];
  }
  cachedNotes = notes;

  try {
    await browser.runtime.sendMessage({ action: "setTaskNotes", notes });
  } catch {
    await browser.storage?.local?.set({ taskNotes: notes });
  }
}

function computeItemKey(rightContainer: HTMLElement): string {
  const title =
    rightContainer.querySelector(".headerTitle-fiIgK")?.textContent?.trim() ||
    rightContainer.querySelector("#planner-detail-header")?.textContent?.trim() ||
    "";
  const period =
    rightContainer.querySelector(".period-view")?.textContent?.trim() || "";
  const course =
    rightContainer.querySelector(".courses-view")?.textContent?.trim() || "";

  return `planner_${title}_${period}_${course}`.replace(/\s+/g, " ");
}

async function injectNoteBox(container: HTMLElement) {
  // Synchronous guard: prevent race condition when observer fires before async completes
  if (
    container.querySelector(".smpp-planner-detail-notes") ||
    container.dataset["smppNotesPending"]
  ) {
    return;
  }
  container.dataset["smppNotesPending"] = "1";

  const leftSection =
    container.querySelector<HTMLElement>(".js-content-container--left") ||
    container.querySelector<HTMLElement>(".content-container--left");

  if (!leftSection) {
    delete container.dataset["smppNotesPending"];
    return;
  }

  const noteKey = computeItemKey(container);
  const notes = await getTaskNotes();
  const existingNote = notes[noteKey] || "";
  const savedHeight = localStorage.getItem("smpp_note_textarea_height");

  const noteBlock = document.createElement("div");
  noteBlock.classList.add("smpp-planner-detail-notes");

  const label = document.createElement("span");
  label.classList.add("smpp-planner-note-label");
  label.textContent = "Notities";

  const textarea = document.createElement("textarea");
  textarea.classList.add("smpp-planner-note-textarea");
  textarea.placeholder = "Voeg hier je eigen notitie toe...";
  textarea.value = existingNote;
  if (savedHeight) {
    textarea.style.height = savedHeight;
  }

  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  textarea.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(async () => {
      await saveTaskNote(noteKey, textarea.value);
    }, 400);
  });

  textarea.addEventListener("mouseup", () => {
    if (textarea.style.height) {
      localStorage.setItem("smpp_note_textarea_height", textarea.style.height);
    }
  });

  textarea.addEventListener("keydown", (e) => {
    e.stopPropagation();
  });

  noteBlock.appendChild(label);
  noteBlock.appendChild(textarea);

  const emptyState = leftSection.querySelector<HTMLElement>(".js-emptystate");
  if (emptyState) {
    emptyState.style.display = "none";
  }
  leftSection.classList.remove("no-content");

  leftSection.appendChild(noteBlock);
  delete container.dataset["smppNotesPending"];
}

export function initPlannerDetailNotes() {
  const check = () => {
    const panels = document.querySelectorAll<HTMLElement>(
      ".splitdetail__content--right, .js-splitdetail-content-right"
    );
    panels.forEach((panel) => {
      injectNoteBox(panel);
    });
  };

  check();

  const observer = new MutationObserver(() => {
    check();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });
}
