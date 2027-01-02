/** The editor measures the same envelope the transport sends, including
 * the action and request identifier. Keep the byte budget and wire in sync. */
export function socialPacket(action: string, fields: Record<string, unknown>, request_id: string) {
  return { type: "social_request", ...fields, action, request_id };
}
