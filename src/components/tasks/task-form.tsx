"use client";

import { saveTask } from "@/actions/projects";
import { AutoForm, type FieldGroup, type Values } from "@/components/form/auto-form";
import { FormDialog } from "@/components/form/dialogs";
import { Button } from "@/components/ui/button";
import { options, PRIORITY, TASK_STATUS, type Option } from "@/lib/labels";
import { taskSchema } from "@/lib/schemas/projects";

const blank: Values = { title: "", description: "", projectId: "", parentId: "", assigneeId: "", startDate: "", dueDate: "", priority: "MEDIUM", status: "TODO", estimate: "", actual: "" };

const groups = (partners: Option[], withProject: boolean): FieldGroup[] => [
  {
    fields: [
      { name: "title", label: "Task", required: true, full: true },
      ...(withProject ? [{ name: "projectId", label: "Project", type: "combo", source: "projects", placeholder: "None: a general task", full: true } as const] : []),
      { name: "assigneeId", label: "Assigned to", type: "select", options: partners, emptyOption: "Nobody yet" },
      { name: "dueDate", label: "Due", type: "date" },
      { name: "priority", label: "Priority", type: "select", options: options(PRIORITY) },
      { name: "status", label: "Status", type: "select", options: options(TASK_STATUS) },
      { name: "startDate", label: "Start", type: "date" },
      { name: "estimate", label: "Estimated hours", type: "number", placeholder: "4" },
      { name: "actual", label: "Hours spent", type: "number", placeholder: "3.5" },
      { name: "description", label: "Details", type: "textarea", rows: 3 },
    ],
  },
];

export function TaskForm({ id, defaults, labels, partners }: { id?: string; defaults: Values; labels?: Record<string, string>; partners: Option[] }) {
  return (
    <AutoForm
      schema={taskSchema}
      action={(input) => saveTask({ ...input, id })}
      defaults={{ ...blank, ...defaults }}
      labels={labels}
      groups={groups(partners, !defaults.parentId)}
      submitLabel={id ? "Save changes" : "Add task"}
      successMessage={id ? "Task updated" : "Task added"}
      redirectTo={(data: { id: string }) => `/tasks/${data.id}`}
    />
  );
}

export function TaskDialog({ projectId, parentId, assigneeId, partners, label = "Add task", variant = "default" }: { projectId?: string | null; parentId?: string; assigneeId?: string | null; partners: Option[]; label?: string; variant?: "default" | "outline" | "ghost" }) {
  return (
    <FormDialog
      title={parentId ? "Add a subtask" : "Add a task"}
      trigger={
        <Button size="sm" variant={variant}>
          {label}
        </Button>
      }
      schema={taskSchema}
      action={saveTask}
      defaults={{ ...blank, projectId: projectId ?? "", parentId: parentId ?? "", assigneeId: assigneeId ?? "" }}
      groups={groups(partners, false)}
      submitLabel="Add task"
      successMessage="Task added"
    />
  );
}
