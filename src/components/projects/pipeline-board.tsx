"use client";

import { startTransition, useOptimistic, useState } from "react";
import { toast } from "sonner";
import { setProjectStatus } from "@/actions/projects";
import { BoardView, type BoardCard, type BoardLane } from "@/components/board";
import { PaymentDialog } from "@/components/finance/dialogs";
import { Button } from "@/components/ui/button";
import type { PROJECT_STATUS } from "@/lib/labels";
import { planMove, STAGE, type ProjectStage, type Stage } from "@/lib/pipeline";
import type { ConvertLead } from "@/server/projects/view";
import { ConvertDialog } from "./convert-dialog";

type Status = keyof typeof PROJECT_STATUS;

export type PipelineCard = BoardCard & { column: Stage } & ({ kind: "lead"; lead: ConvertLead } | { kind: "project"; status: Status; paid: boolean; due: string });
type ProjectCard = Extract<PipelineCard, { kind: "project" }>;

const COLUMNS = Object.entries(STAGE).map(([key, label]) => ({ key, label }));
const plan = (card: PipelineCard, to: string) => planMove({ stage: card.column, paid: card.kind === "project" && card.paid }, to as Stage);

/** Every job from enquiry to handover. Dropping a card does what the step means: creates the project, records the advance or sets the status. */
export function PipelineBoard({ cards, lanes }: { cards: PipelineCard[]; lanes?: BoardLane[] }) {
  const [shown, place] = useOptimistic(cards, (current, change: { id: string; column: Stage }) => current.map((card) => (card.id === change.id ? { ...card, column: change.column } : card)));
  const [dialog, setDialog] = useState<{ kind: "convert"; lead: ConvertLead; stage?: ProjectStage } | { kind: "pay"; card: ProjectCard } | null>(null);
  const close = () => setDialog(null);

  function setStatus(card: ProjectCard, column: Stage, status: Status, undo = true) {
    startTransition(async () => {
      place({ id: card.id, column });
      try {
        const result = await setProjectStatus({ id: card.id, status });
        if (!result.ok) toast.error(result.error);
        else if (undo) toast.success(`${card.name} moved to ${STAGE[column]}`, { action: { label: "Undo", onClick: () => setStatus(card, card.column, card.status, false) } });
      } catch {
        toast.error("The server could not be reached, so nothing was moved.");
      }
    });
  }

  return (
    <>
      <BoardView
        columns={COLUMNS}
        cards={shown}
        lanes={lanes}
        refuse={(card, to) => {
          const move = plan(card, to);
          return move.kind === "refused" ? move.reason : null;
        }}
        onMove={(card, to) => {
          const move = plan(card, to);
          if (card.kind === "lead") setDialog({ kind: "convert", lead: card.lead, stage: to as ProjectStage });
          else if (move.kind === "pay") setDialog({ kind: "pay", card });
          else if (move.kind === "status") setStatus(card, to as Stage, move.status);
        }}
        footer={(card) =>
          card.kind === "lead" && (
            <Button size="sm" variant="outline" className="mt-3 w-full" aria-label={`Convert the enquiry from ${card.name}`} onClick={() => setDialog({ kind: "convert", lead: card.lead })}>
              Convert to project
            </Button>
          )
        }
      />
      {dialog?.kind === "convert" && <ConvertDialog lead={dialog.lead} stage={dialog.stage} onClose={close} />}
      {dialog?.kind === "pay" && (
        <PaymentDialog
          title="Record the advance"
          project={{ id: dialog.card.id, name: dialog.card.name }}
          onClose={close}
          onSaved={() => {
            // The payment puts a new project under Advance paid. One that was further along also has to step back.
            if (dialog.card.column !== "CONFIRMED") setStatus(dialog.card, "ADVANCE", "CONFIRMED", false);
          }}
        />
      )}
    </>
  );
}
