import { useEffect, useRef, useState } from "react";
import { importWardrobePack } from "./wardrobePack";

export function WardrobePackPicker({ onReady }: { onReady?: () => void } = {}) {
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  async function open(file: File) {
    setLoading(true);
    setMessage("Opening wardrobe pack…");
    try {
      const total = await importWardrobePack(file, n => setMessage("Loaded " + n + " models…"));
      setMessage(total + " models ready on this device.");
      if (mounted.current) onReady?.();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not open the wardrobe pack."); }
    finally { setLoading(false); }
  }
  return <div className="wardrobe-pack-picker">
    <label className="hairstyle-file">Load wardrobe pack
      <input type="file" aria-label="Load wardrobe pack" accept=".zip,application/zip" disabled={loading}
        onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void open(file); }} />
    </label>
    {message && <span role="status">{message}</span>}
  </div>;
}
