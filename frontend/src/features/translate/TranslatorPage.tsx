import { OfflineBanner } from "@/components/OfflineBanner";
import { ConversationPanel } from "@/features/conversation/ConversationPanel";
import { ModeSwitch } from "@/features/conversation/components/ModeSwitch";
import { useModePreference } from "@/features/conversation/useModePreference";
import { ProviderSelect } from "@/features/translate/components/ProviderSelect";
import { useTranslator } from "@/features/translate/hooks/useTranslator";
import { AUTOMATIC_PROVIDER } from "@/features/translate/providers";
import { TranslateWorkspace } from "@/features/translate/TranslateWorkspace";

const INTRO = {
  translate: "Type, paste or dictate text, choose a language, and press Translate.",
  conversation: "Take turns speaking: each of you hears the other in your own language.",
} as const;

export function TranslatorPage() {
  const translator = useTranslator();
  const { mode, setMode } = useModePreference();

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-3">
          <h1 className="font-instrument text-3xl font-semibold tracking-tight sm:text-4xl">
            {mode === "translate" ? "Translate" : "Conversation"}
          </h1>
          <p className="text-ink-muted">{INTRO[mode]}</p>
          <ModeSwitch mode={mode} onChange={setMode} />
        </div>
        <div className="sm:w-64">
          <ProviderSelect
            providers={translator.providers.data}
            value={translator.provider}
            onChange={translator.setProvider}
          />
        </div>
      </div>
      {!translator.isOnline && <OfflineBanner />}
      {mode === "translate" ? (
        <TranslateWorkspace translator={translator} />
      ) : (
        <ConversationPanel
          provider={translator.provider === AUTOMATIC_PROVIDER ? null : translator.provider}
          languages={translator.languages.data}
          defaults={{ source: translator.source, target: translator.target }}
        />
      )}
    </div>
  );
}
