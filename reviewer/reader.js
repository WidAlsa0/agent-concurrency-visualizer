// The box under the controls. It shows one draft and its review.
const STAMPS = { approved: "APPROVED", rejected: "REJECTED" };

// `chosen` is the term that was clicked, or null to follow the reviews.
function showDraft(state, chosen, moment) {
  const box = document.getElementById("reader");
  const set = (id, text) => { document.getElementById(id).textContent = text; };
  const item = chosen ?? state.lastReview;
  const paper = state.papers[item];

  box.classList.toggle("holding", moment.holding);
  document.getElementById("time-left").style.width = moment.holding ? `${100 * (1 - moment.progress)}%` : 0;

  if (!paper) {
    set("reader-title", "");
    set("reader-text", "Reviews will appear here. Click a ball to read that draft.");
  } else if (paper.status === "new") {
    set("reader-title", item);
    set("reader-text", `${paper.writer} is still writing the first draft.`);
  } else {
    set("reader-title", `${item}, draft ${paper.draft}, written by ${paper.author}`);
    set("reader-text", paper.text);
  }
  set("reader-stamp", STAMPS[paper?.status] ?? "");
  set("reader-note", paper?.note ?? (paper?.status === "written" ? "Not reviewed yet" : ""));
}
