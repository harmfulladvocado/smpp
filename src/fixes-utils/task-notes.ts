import { browser } from "../common/utils.js";

let cachedNotes: Record<string, string> | null = null;

export async function getTaskNotes(): Promise<Record<string, string>> {
  if (cachedNotes) return cachedNotes;

  try {
    const res = await browser.runtime.sendMessage({ action: "getTaskNotes" });
    if (res && typeof res === "object") {
      cachedNotes = res;
      return cachedNotes;
    }
  } catch {}

  try {
    const data = await browser.storage?.local?.get("taskNotes");
    if (data?.taskNotes) {
      cachedNotes = data.taskNotes;
      return cachedNotes;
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

  if (!title && !period && !course) return "";

  return `planner_${title}_${period}_${course}`.replace(/\s+/g, " ");
}

async function injectNoteBox(container: HTMLElement): Promise<void> {
  const noteKey = computeItemKey(container);
  if (!noteKey || container.dataset["smppNotesPending"]) return;

  const existingNoteBlock = container.querySelector<HTMLElement>(
    ".smpp-planner-detail-notes"
  );

  if (existingNoteBlock?.dataset["smppNoteKey"] === noteKey) {
    return;
  }

  existingNoteBlock?.remove();
  container.dataset["smppNotesPending"] = "1";

  try {
    const leftSection =
      container.querySelector<HTMLElement>(".js-content-container--left") ||
      container.querySelector<HTMLElement>(".content-container--left");

    if (!leftSection) return;

    const notes = await getTaskNotes();

    // Het paneel kan tijdens het laden naar een andere taak zijn gewisseld.
    if (!container.isConnected) return;
    if (computeItemKey(container) !== noteKey) {
      queueMicrotask(() => {
        void injectNoteBox(container);
      });
      return;
    }

    const savedHeight = localStorage.getItem("smpp_note_textarea_height");
    const noteBlock = document.createElement("div");
    noteBlock.classList.add("smpp-planner-detail-notes");
    noteBlock.dataset["smppNoteKey"] = noteKey;

    const label = document.createElement("span");
    label.classList.add("smpp-planner-note-label");
    label.textContent = "Notities";

    const textarea = document.createElement("textarea");
    textarea.classList.add("smpp-planner-note-textarea");
    textarea.placeholder = "Voeg hier je eigen notitie toe...";
    textarea.value = notes[noteKey] || "";

    if (savedHeight) {
      textarea.style.height = savedHeight;
    }

    let debounceTimer: ReturnType<typeof setTimeout> | undefined;

    textarea.addEventListener("input", () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void saveTaskNote(noteKey, textarea.value);
      }, 400);
    });

    textarea.addEventListener("mouseup", () => {
      if (textarea.style.height) {
        localStorage.setItem(
          "smpp_note_textarea_height",
          textarea.style.height
        );
      }
    });

    textarea.addEventListener("keydown", (event) => {
      event.stopPropagation();
    });

    noteBlock.appendChild(label);
    noteBlock.appendChild(textarea);

    const emptyState =
      leftSection.querySelector<HTMLElement>(".js-emptystate");

    if (emptyState) {
      emptyState.style.display = "none";
    }

    leftSection.classList.remove("no-content");
    leftSection.appendChild(noteBlock);
  } finally {
    delete container.dataset["smppNotesPending"];
  }
}

export function initPlannerDetailNotes(): void {
  const check = () => {
    const panels = document.querySelectorAll<HTMLElement>(
      ".splitdetail__content--right, .js-splitdetail-content-right"
    );

    panels.forEach((panel) => {
      void injectNoteBox(panel);
    });
  };

  check();

  const observer = new MutationObserver(check);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });
}