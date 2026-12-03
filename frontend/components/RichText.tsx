/** Plain text with paragraphs, line breaks and clickable links. Never renders HTML from users. */
const URL_RE = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g;

export function RichText({ text, className = "" }: { text: string; className?: string }) {
  const paragraphs = text.split(/\n{2,}/).filter((p) => p.trim());
  return (
    <div className={`flex flex-col gap-3 break-words ${className}`}>
      {paragraphs.map((para, i) => (
        <p key={i} className="whitespace-pre-line">
          {para.split(URL_RE).map((part, j) =>
            j % 2 === 1 ? (
              <a key={j} href={part} target="_blank" rel="nofollow ugc noopener noreferrer" className="text-lime underline-offset-2 hover:underline">
                {part}
              </a>
            ) : (
              part
            ),
          )}
        </p>
      ))}
    </div>
  );
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
