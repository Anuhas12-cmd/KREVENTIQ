import * as Menu from "@radix-ui/react-dropdown-menu";
import { useRef, useState } from "react";
import {
  Check,
  CalendarDays,
  Network,
  ShieldCheck,
  Waypoints,
  ChevronDown,
  FileText,
} from "lucide-react";
import type { Analysis, Mode, Tool, Passage } from "./lib/api";
import { EvidenceVisual } from "./EvidenceVisual";

export const tools = {
  verity: {
    name: "Verity",
    description: "Compare claims and spot conflicts",
    icon: ShieldCheck,
    help: "Compare policy values and flag possible conflicts.",
    sample: "Do the book and e-book borrowing limits conflict?",
    prompt: "Compare limits",
    verb: "comparing claims",
  },
  chronos: {
    name: "Chronos",
    description: "Track policy changes over time",
    icon: CalendarDays,
    help: "Check which dated policy applied on a specific day.",
    sample: "How many books could I borrow?",
    prompt: "Check past limits",
    verb: "checking revisions",
  },
  neuron: {
    name: "Neuron",
    description: "Connect evidence across passages",
    icon: Network,
    help: "Follow connections across passages, one source at a time.",
    sample: "How does a member get an e-book when all copies are on loan?",
    prompt: "Trace an e-book hold",
    verb: "tracing connections",
  },
};
export function toolFor(mode: Mode) {
  return mode === "chat" || mode === "search" ? undefined : tools[mode];
}

export function ToolPicker({
  mode,
  setMode,
  disabled,
}: {
  mode: Mode;
  setMode: (mode: Mode) => void;
  disabled: boolean;
}) {
  const tool = toolFor(mode);
  const Icon = tool?.icon ?? Waypoints;
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <Menu.Root modal={false} open={open} onOpenChange={setOpen}>
      <Menu.Trigger
        ref={trigger}
        disabled={disabled}
        className="tool-picker"
        data-tool={tool ? mode : undefined}
        aria-label={
          tool ? "Intelligence tool, " + tool.name : "Intelligence tools"
        }
      >
        <Icon />
        {tool?.name ?? "Tools"}
        <ChevronDown className="tool-chevron" />
      </Menu.Trigger>
      <Menu.Portal container={trigger.current?.closest<HTMLElement>(".app")}>
        <Menu.Content
          className="tool-menu"
          side="top"
          align="center"
          sideOffset={12}
          collisionPadding={12}
          aria-label="Intelligence tools"
        >
          <Menu.Label className="tool-heading">Intelligence tools</Menu.Label>
          <Menu.RadioGroup
            value={mode}
            onValueChange={(value) => setMode(value as Tool)}
          >
            {(Object.keys(tools) as Tool[]).map((id) => {
              const { icon: Symbol, name, description } = tools[id];
              return (
                <Menu.RadioItem
                  key={id}
                  value={id}
                  textValue={name}
                  className="tool-option"
                  data-tool={id}
                >
                  <span className="tool-symbol">
                    <Symbol />
                  </span>
                  <span className="tool-copy">
                    {name}
                    <small>{description}</small>
                  </span>
                  <Menu.ItemIndicator className="tool-check">
                    <Check />
                  </Menu.ItemIndicator>
                </Menu.RadioItem>
              );
            })}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
const statuses: Record<Analysis["status"], string> = {
  unknown: "Insufficient evidence",
  agreement: "Matching values",
  conflict: "Possible conflict",
  distinct: "Different scopes",
  revision: "Policy change",
  historical: "Dated evidence",
  connected: "Connected passages",
};
export function Findings({
  hideSummary,
  mode,
  asOf,
  data,
  inspect,
}: {
  hideSummary?: boolean;
  mode: Mode;
  asOf?: string;
  data: Analysis;
  inspect: (p: Passage) => void;
}) {
  const [visual, setVisual] = useState(false);
  const tool = toolFor(mode);
  const Icon = tool?.icon;
  const view =
    mode === "verity"
      ? "Claim chart"
      : mode === "chronos"
        ? "Timeline"
        : "Connection map";
  return (
    <section className={"findings " + data.status} data-tool={mode}>
      <div className="finding-heading">
        <strong>{statuses[data.status]}</strong>
        {Icon && data.items.length > 0 && (
          <div role="group" aria-label="Evidence view" className="view-choice">
            <button aria-pressed={!visual} onClick={() => setVisual(false)}>
              List
            </button>
            <button aria-pressed={visual} onClick={() => setVisual(true)}>
              <Icon />
              {view}
            </button>
          </div>
        )}
      </div>
      {!hideSummary && data.status !== "connected" && <p>{data.summary}</p>}
      {visual ? (
        <EvidenceVisual
          mode={mode}
          asOf={asOf}
          items={data.items}
          inspect={inspect}
        />
      ) : (
        <ol>
          {data.items.map((item, i) => (
            <li key={i} className={item.selected ? "applicable" : ""}>
              <button className="finding" onClick={() => inspect(item.passage)}>
                <span className="step">{i + 1}</span>
                <span className="finding-body">
                  <small>{item.label}</small>
                  {item.effective && (
                    <small>
                      {item.selected ? "Selected · " : ""}
                      {item.effective}
                      {item.expires ? " — " + item.expires : ""}
                      {item.version != null ? " · v" + item.version : ""}
                    </small>
                  )}
                  {item.value}
                </span>
                <small className="finding-source">
                  <FileText />
                  {item.passage.source} · p. {item.passage.page}
                </small>
              </button>
              {item.header && (
                <button
                  className="citation"
                  onClick={() => inspect(item.header!)}
                >
                  View date source · p. {item.header.page}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
