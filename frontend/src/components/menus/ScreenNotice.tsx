import { useScreenNotice, type NoticeRole } from "./useScreenNotice";
import { useEffect } from "react";

export function ScreenNotice({ message, eventId, role, label }: { message?: string | null; eventId?: string | number; role?: NoticeRole; label?: string }) {
  const show = useScreenNotice();
  useEffect(() => { show(message ?? "", role, label); }, [show, message, eventId, role, label]);
  return null;
}
