/**
 * Feedback email subject. Fixed format so feedback mail can be found with one search:
 *   [SocialIntel Feedback] #<id> <Idea|Bug|Other>: <first 60 characters of the message>
 */
export const FEEDBACK_SUBJECT_TAG = "[SocialIntel Feedback]";
const KIND_LABEL: Record<string, string> = { idea: "Idea", bug: "Bug", other: "Other" };

export function feedbackKindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? "Other";
}

export function feedbackSubject(id: number, kind: string, message: string): string {
  const oneLine = message.replace(/\s+/g, " ").trim();
  const head = oneLine.length > 60 ? `${oneLine.slice(0, 59).trimEnd()}…` : oneLine;
  return `${FEEDBACK_SUBJECT_TAG} #${id} ${feedbackKindLabel(kind)}: ${head}`;
}
