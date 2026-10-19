type Props = { greeting?: boolean; paused?: boolean };

export default function SupportChatMascot({ greeting = false, paused = false }: Props) {
  return (
    <svg
      viewBox="0 0 96 108"
      aria-hidden="true"
      focusable="false"
      className={`support-chat-cat${greeting ? " support-chat-cat--greeting" : ""}${paused ? " support-chat-cat--paused" : ""}`}
    >
      <g className="support-chat-cat__tail">
        <path d="M67 76c19 2 25-8 21-17-3-6-11-5-12 1-1 4 3 7 6 5" fill="none" stroke="#3c2b22" strokeWidth="8" strokeLinecap="round" />
        <path d="M67 76c19 2 25-8 21-17-3-6-11-5-12 1-1 4 3 7 6 5" fill="none" stroke="#76523a" strokeWidth="4" strokeLinecap="round" />
      </g>
      <ellipse cx="48" cy="98" rx="29" ry="5" fill="#1a1512" opacity=".12" />
      <path d="M26 37 22 15l19 12M70 37l4-22-19 12" fill="#76523a" stroke="#3c2b22" strokeWidth="4" strokeLinejoin="round" />
      <path d="m29 29-1-7 8 6m30 1 8-7-1 9" fill="#d99182" />
      <path d="M24 52c0-18 10-30 24-30s24 12 24 30v19c0 7-4 12-11 14H35c-7-2-11-7-11-14Z" fill="#76523a" stroke="#3c2b22" strokeWidth="4" />
      <path d="M34 45c3-3 7-3 10 0m8 0c3-3 7-3 10 0" fill="none" stroke="#1a1512" strokeWidth="3" strokeLinecap="round" />
      <g className="support-chat-cat__eyes" fill="#1a1512">
        <ellipse cx="39" cy="50" rx="2.5" ry="4" />
        <ellipse cx="57" cy="50" rx="2.5" ry="4" />
      </g>
      <path d="M39 57c2-4 6-6 9-6s7 2 9 6c-1 9-6 13-9 13s-8-4-9-13Z" fill="#f6e8d2" />
      <path d="M45 57c0-2 6-2 6 0l-3 3Z" fill="#c96f5b" />
      <path d="M48 60v3m0 0c-2 3-5 3-7 1m7-1c2 3 5 3 7 1" fill="none" stroke="#3c2b22" strokeWidth="1.8" strokeLinecap="round" />
      <g className="support-chat-cat__body">
        <path d="M30 77c2-9 8-14 18-14s16 5 18 14l5 19H25Z" fill="#f6e8d2" stroke="#3c2b22" strokeWidth="4" strokeLinejoin="round" />
        <path d="m34 72 14 10 14-10 5 24H29Z" fill="#c2410c" stroke="#3c2b22" strokeWidth="3" strokeLinejoin="round" />
        <path d="M39 77h18l-2 8H41Z" fill="#f6e8d2" />
        <text x="48" y="83" textAnchor="middle" fill="#3c2b22" fontSize="5" fontWeight="700" fontFamily="Arial, sans-serif">EPIC</text>
      </g>
      <g className="support-chat-cat__cup">
        <path d="M12 83h16l-2 13H14Z" fill="#faf7f2" stroke="#3c2b22" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M28 86h3c3 0 3 6-1 6h-3" fill="none" stroke="#3c2b22" strokeWidth="2.5" />
        <path d="M16 81c-2-4 2-4 0-7m6 7c-2-4 2-4 0-7" fill="none" stroke="#c2410c" strokeWidth="1.8" strokeLinecap="round" />
      </g>
      <g className="support-chat-cat__paw">
        <path d="M68 75c9-3 14 2 14 8 0 5-4 8-9 7l-8-3" fill="#76523a" stroke="#3c2b22" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M72 84h.1m5-1h.1" stroke="#f6e8d2" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}
