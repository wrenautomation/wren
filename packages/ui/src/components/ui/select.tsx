/**
 * One choice of many (base-ui Select): a field that opens a list, the picked one ticked. Keys,
 * typeahead and Escape come from base-ui. The list looks like the kit menu (menu.tsx).
 */
import { Select as SelectPrimitive } from "@base-ui/react/select";
import { cn } from "cn";
import { Icon } from "../../icons.js";

export function Select<T extends string>({
  value,
  items,
  onChange,
  labelledBy,
  className,
}: {
  value: T;
  items: readonly { value: T; label: string; hint?: string | undefined }[];
  onChange: (value: T) => void;
  /** The id of what names it (a settings row's label). */
  labelledBy?: string | undefined;
  className?: string | undefined;
}) {
  return (
    <SelectPrimitive.Root
      value={value}
      items={items}
      onValueChange={(v) => {
        if (v !== null) onChange(v as T);
      }}
    >
      <SelectPrimitive.Trigger
        aria-labelledby={labelledBy}
        className={cn(
          "inline-flex h-8 w-full min-w-40 cursor-pointer items-center justify-between gap-2 rounded-(--ui-radius) bg-(--ui-paper) pr-2 pl-3 text-left text-[13px] text-(--ui-ink) shadow-[inset_0_0_0_1px_var(--ui-hair)] outline-none hover:bg-(--ui-hover) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-focus) data-popup-open:bg-(--ui-hover)",
          className,
        )}
      >
        <SelectPrimitive.Value className="min-w-0 truncate" />
        <SelectPrimitive.Icon className="flex-none text-(--ui-ink-2)">
          <Icon name="down" className="size-3.5" strokeWidth={2} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Positioner
          sideOffset={4}
          alignItemWithTrigger={false}
          className="isolate z-50 outline-none"
        >
          <SelectPrimitive.Popup className="z-50 max-h-(--available-height) w-max max-w-80 min-w-(--anchor-width) origin-(--transform-origin) overflow-y-auto rounded-(--ui-radius-panel) bg-popover p-1 text-popover-foreground shadow-(--ui-float) outline-hidden duration-100 ease-(--ui-ease) data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95">
            <SelectPrimitive.List>
              {items.map((i) => (
                <SelectPrimitive.Item
                  key={i.value}
                  value={i.value}
                  className="flex min-h-8 w-full cursor-pointer items-center gap-2.5 rounded-[calc(var(--ui-radius-panel)-4px)] px-2 py-1 text-left text-[13px] text-(--ui-ink) outline-none select-none data-highlighted:bg-(--ui-hover) max-[900px]:min-h-11"
                >
                  <span className="min-w-0 flex-1">
                    <SelectPrimitive.ItemText className="block wrap-anywhere">
                      {i.label}
                    </SelectPrimitive.ItemText>
                    {i.hint ? (
                      <span className="block text-[12px] text-(--ui-ink-2)">{i.hint}</span>
                    ) : null}
                  </span>
                  <SelectPrimitive.ItemIndicator className="flex-none text-(--ui-ink)">
                    <Icon name="check" className="size-3.5" strokeWidth={2.5} />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.List>
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
