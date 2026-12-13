import { Check, ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { COUNTRIES, countryFlag, DEFAULT_COUNTRY, findCountry } from "@/lib/mmpay/countries";

const strip = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Campo de telemóvel com seletor de país (bandeira + indicativo) e pesquisa. */
export function CountryPhoneInput(props: {
  country: string;
  onCountryChange: (code: string) => void;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const current = findCountry(props.country) ?? findCountry(DEFAULT_COUNTRY)!;
  const items = useMemo(
    () =>
      COUNTRIES.map((c) => ({
        ...c,
        flag: countryFlag(c.code),
        keywords: [strip(c.name), c.code.toLowerCase(), `+${c.dial}`, c.dial],
      })),
    [],
  );

  return (
    <div className={`mt-2 flex w-full items-stretch rounded-full border bg-background focus-within:border-primary ${props.invalid ? "border-destructive" : "border-border"}`}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`País: ${current.name} (+${current.dial})`}
            className="flex shrink-0 items-center gap-1.5 rounded-l-full border-r border-border py-3 pl-4 pr-3 text-sm text-foreground outline-none hover:bg-muted/40"
          >
            <span className="text-base leading-none">{countryFlag(current.code)}</span>
            <span className="tabular-nums">+{current.dial}</span>
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[min(20rem,calc(100vw-2rem))] p-0">
          <Command>
            <CommandInput
              placeholder="Pesquisar país…"
              className="border-0 shadow-none outline-none ring-0 focus:outline-none focus-visible:ring-0"
            />
            <CommandList className="max-h-[260px]">
              <CommandEmpty>Nenhum país encontrado.</CommandEmpty>
              {items.map((c) => (
                <CommandItem
                  key={c.code}
                  value={c.code}
                  keywords={c.keywords}
                  onSelect={() => {
                    props.onCountryChange(c.code);
                    setOpen(false);
                  }}
                  className="gap-2"
                >
                  <span className="text-base leading-none">{c.flag}</span>
                  <span className="flex-1 truncate">{c.name}</span>
                  <span className="tabular-nums opacity-70">+{c.dial}</span>
                  {c.code === current.code ? <Check className="h-4 w-4 text-primary" /> : null}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <input
        type="tel"
        required
        autoComplete="tel-national"
        inputMode="tel"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        onBlur={props.onBlur}
        aria-invalid={props.invalid || undefined}
        placeholder={current.code === "PT" ? "912 345 678" : "Número de telemóvel"}
        className="min-w-0 flex-1 rounded-r-full bg-transparent px-4 py-3 text-sm text-foreground outline-none"
      />
    </div>
  );
}
