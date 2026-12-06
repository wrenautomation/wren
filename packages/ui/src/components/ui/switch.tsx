import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "cn";

/** An on/off switch (Base UI): a settings row's boolean. The thumb slides; the track eases to ink. */
function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "relative inline-flex h-[18px] w-[30px] flex-none cursor-pointer items-center rounded-full border-0 bg-[color-mix(in_srgb,var(--ui-ink)_40%,transparent)] p-0.5 transition-colors duration-150 ease-(--ui-ease) outline-none focus-visible:ring-2 focus-visible:ring-(--ui-focus) focus-visible:ring-offset-2 focus-visible:ring-offset-(--ui-paper) data-[checked]:bg-(--ui-accent) data-[disabled]:cursor-default data-[disabled]:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="block size-[14px] rounded-full bg-(--ui-paper) shadow-(--ui-knob) transition-transform duration-150 ease-(--ui-ease) data-[checked]:translate-x-3 [[data-motion=less]_&]:transition-none"
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
