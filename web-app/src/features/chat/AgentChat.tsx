import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { usePreferences } from "../../app/preferences";
import { errorMessage, request } from "../../services/api";

const examples = ["chatPendingActivities", "chatResolvedActivities", "chatExample"] as const;

interface ChatTurn {
  message: string;
  reply: string;
  jiraIssue?: { key: string; url: string } | null;
}

interface ChatResponse {
  reply: string;
  conversation_token: string;
  jira_issue?: ChatTurn["jiraIssue"];
}

export function AgentChat({ onOpenInspections }: { onOpenInspections: () => void }) {
  const { t } = usePreferences();
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [conversation, setConversation] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const history = useRef<HTMLDivElement>(null);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);

  useEffect(() => {
    const log = history.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [turns, busy]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = message.trim();
    if (pending.current || !text) return;
    const data = new FormData();
    data.set("message", text);
    if (conversation) data.set("conversation_token", conversation);

    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try {
      const response = await request<ChatResponse>("/chat/messages", {
        method: "POST",
        body: data,
        signal: controller.signal,
      });
      setTurns((previous) => [...previous, {
        message: text,
        reply: response.reply,
        jiraIssue: response.jira_issue,
      }]);
      setConversation(response.conversation_token);
      setMessage("");
    } catch (cause) {
      if (!controller.signal.aborted) setError(errorMessage(cause));
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function newChat() {
    setTurns([]);
    setConversation("");
    setMessage("");
    setError("");
    input.current?.focus();
  }

  return (
    <section aria-labelledby="agent-chat-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 id="agent-chat-title" className="text-2xl font-bold">{t("agentChat")}</h1>
          <p className="mt-1 text-sm text-muted">{t("chatAgentName")}</p>
        </div>
        <button className="button" type="button" disabled={busy} onClick={newChat}>
          <span className="material-icons app-icon" aria-hidden="true">add</span>
          {t("chatNew")}
        </button>
      </div>

      <div className="panel p-0 sm:p-0">
        <div
          aria-label={t("agentChat")}
          className="flex max-h-[min(55dvh,36rem)] min-h-56 flex-col gap-4 overflow-y-auto p-4 sm:min-h-80 sm:p-6"
          ref={history}
          role="log"
          tabIndex={0}
        >
          {!turns.length && (
            <div className="my-auto grid justify-items-start gap-3">
              <p className="text-sm text-muted">{t("chatIntro")}</p>
              <div className="flex flex-wrap gap-2">
                {examples.map((example) => (
                  <button
                    className="button text-left"
                    disabled={busy}
                    key={example}
                    onClick={() => {
                      setMessage(t(example));
                      input.current?.focus();
                    }}
                    type="button"
                  >
                    {t(example)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {turns.map((turn, index) => (
            <div className="grid shrink-0 gap-3" key={index}>
              <div className="w-fit max-w-[90%] justify-self-end rounded-xl bg-accent-soft px-4 py-3 text-sm wrap-anywhere">
                <p className="mb-1 text-xs font-semibold text-muted">{t("chatYou")}</p>
                {turn.message && <p className="whitespace-pre-wrap">{turn.message}</p>}
              </div>
              <div className="w-fit max-w-[95%] rounded-xl bg-subtle px-4 py-3 text-sm wrap-anywhere">
                <p className="mb-2 text-xs font-semibold text-muted">{t("chatAgentName")}</p>
                <p className="leading-relaxed whitespace-pre-wrap">{turn.reply}</p>
                {turn.jiraIssue && (
                  <a className="mt-2 inline-block font-semibold text-accent underline"
                    href={turn.jiraIssue.url} target="_blank" rel="noreferrer">
                    {t("openJiraTicket", { key: turn.jiraIssue.key })}
                  </a>
                )}
              </div>
            </div>
          ))}
          {busy && <p className="text-sm text-muted">{t("chatWaiting")}</p>}
        </div>

        <form className="grid gap-3 border-t border-line p-4 sm:p-6" onSubmit={send}>
          {error && <p className="error-message" role="alert">{error}</p>}
          <div className="field">
            <label htmlFor="agent-chat-message">{t("chatMessage")}</label>
            <textarea
              className="max-h-48 resize-y"
              disabled={busy}
              id="agent-chat-message"
              maxLength={2500}
              onChange={(event) => setMessage(event.target.value)}
              placeholder={t("chatPlaceholder")}
              ref={input}
              rows={2}
              value={message}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button className="button" onClick={onOpenInspections} type="button">{t("chatOpenInspections")}</button>
            <button className="button button-primary" disabled={busy || !message.trim()} type="submit">
              {t("chatSend")}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
