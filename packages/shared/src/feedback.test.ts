import { describe, expect, it } from "vitest";
import { FEEDBACK_SUBJECT_TAG, feedbackSubject } from "./feedback";

describe("feedbackSubject", () => {
  it("starts with the fixed tag, id and kind", () => {
    expect(feedbackSubject(7, "idea", "Add a dark mode toggle")).toBe(`${FEEDBACK_SUBJECT_TAG} #7 Idea: Add a dark mode toggle`);
  });
  it("collapses whitespace and shortens long messages to 60 characters", () => {
    const s = feedbackSubject(12, "bug", `line one\n\nline   two ${"x".repeat(100)}`);
    expect(s.startsWith("[SocialIntel Feedback] #12 Bug: line one line two")).toBe(true);
    expect(s.split(": ")[1]!.length).toBe(60);
  });
  it("falls back to Other for unknown kinds", () => {
    expect(feedbackSubject(1, "weird", "hello there")).toContain("#1 Other:");
  });
});
