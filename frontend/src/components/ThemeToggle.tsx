import { MonitorIcon, MoonIcon, SunIcon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";
import { nextTheme, useTheme, type ThemePreference } from "@/lib/useTheme";

const LABELS: Record<ThemePreference, string> = {
  light: "Light",
  dark: "Dark",
  system: "System",
};

const ICONS = { light: SunIcon, dark: MoonIcon, system: MonitorIcon } as const;

/** Cycles Light → Dark → System; the label says the current theme and what comes next. */
export function ThemeToggle() {
  const { preference, cycle } = useTheme();
  const Icon = ICONS[preference];
  const label = `Theme: ${LABELS[preference]}. Switch to ${LABELS[nextTheme(preference)]}`;

  return (
    <IconButton label={label} onClick={cycle}>
      <Icon />
    </IconButton>
  );
}
