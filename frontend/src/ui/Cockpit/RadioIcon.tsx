type Transport =
  | "heart"
  | "dislike"
  | "previous"
  | "next"
  | "play"
  | "pause"
  | "restart"
  | "source"
  | "muted"
  | "speaker"
  | "volumeUp"
  | "volumeDown"
  | "power";
/** Vector transport icons render consistently without an emoji/font dependency. */
export function RadioIcon({ name }: { name: Transport }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === "heart" ? (
        <path d="M12 21 3 12C-2 4 8 0 12 7 16 0 26 4 21 12Z" />
      ) : name === "dislike" ? (
        <path d="M17 4H6Q4 4 4 6L2 13Q2 15 4 15H9L8 20Q8 23 11 21L17 14ZM17 4H22V14H17Z" />
      ) : name === "previous" ? (
        <>
          <path d="M5 5v14" />
          <path d="m19 5-11 7 11 7Z" fill="currentColor" />
        </>
      ) : name === "next" ? (
        <>
          <path d="M19 5v14" />
          <path d="m5 5 11 7-11 7Z" fill="currentColor" />
        </>
      ) : name === "play" ? (
        <path d="m8 5 11 7-11 7Z" fill="currentColor" />
      ) : name === "pause" ? (
        <path d="M8 5v14M16 5v14" strokeWidth="3" />
      ) : name === "restart" ? (
        <>
          <path d="M5 8a8 8 0 1 1-1 8" />
          <path d="M4 3v6h6" />
        </>
      ) : name === "muted" || name === "speaker" ? (
        <>
          <path d="M3 9h4l5-5v16l-5-5H3z" />
          <path d={name === "muted" ? "M16 9l6 6m0-6-6 6" : "M16 8q4 4 0 8m3-11q6 7 0 14"} />
        </>
      ) : name === "volumeUp" || name === "volumeDown" ? (
        <>
          <path d="M2 9h3l5-4v14l-5-4H2zM14 12h8" />
          {name === "volumeUp" && <path d="M18 8v8" />}
        </>
      ) : name === "power" ? (
        <>
          <path d="M12 3v9" />
          <path d="M6.3 5.7a8 8 0 1 0 11.4 0" />
        </>
      ) : (
        <path d="M12 4v16M4 12h16" />
      )}
    </svg>
  );
}
