import { useEffect } from "react";


export function AuditionStatus({ message, stop }: { message: string; stop: () => void }) {
  useEffect(() => stop, [stop]);
  return <p className="sr-only" role="status">{message}</p>;
}
