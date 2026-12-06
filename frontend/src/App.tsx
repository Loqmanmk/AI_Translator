import { ThemeToggle } from "@/components/ThemeToggle";
import { LogoMark } from "@/components/ui/Icon";
import { TranslatorPage } from "@/features/translate/TranslatorPage";

export function App() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b border-border bg-canvas/85 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <a
            href="/"
            className="flex items-center gap-2.5 rounded-control font-semibold tracking-tight"
          >
            <LogoMark />
            <span>Translator</span>
          </a>
          <ThemeToggle />
        </div>
      </header>
      <main className="flex-1">
        <TranslatorPage />
      </main>
    </div>
  );
}
