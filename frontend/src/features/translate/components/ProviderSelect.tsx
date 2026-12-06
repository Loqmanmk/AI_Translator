import type { Provider } from "@/api/schemas";
import { Select } from "@/components/ui/Select";
import { AUTOMATIC_PROVIDER, providerLabel } from "@/features/translate/providers";

interface ProviderSelectProps {
  providers: readonly Provider[] | undefined;
  value: string;
  onChange: (provider: string) => void;
}

/**
 * Lets the user pick a translation engine. Engines that are not ready (a model still
 * loading) are listed but disabled, so the user understands why they cannot pick them.
 */
export function ProviderSelect({ providers, value, onChange }: ProviderSelectProps) {
  return (
    <Select
      label="Engine"
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    >
      <option value={AUTOMATIC_PROVIDER}>Automatic (recommended)</option>
      {providers?.map((provider) => (
        <option
          key={provider.name}
          value={provider.name}
          disabled={provider.status !== "available"}
        >
          {providerLabel(provider)}
        </option>
      ))}
    </Select>
  );
}
