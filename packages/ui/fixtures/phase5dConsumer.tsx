/**
 * A strict consumer of what phase 5d of the agent bridge adds:
 * `DataTable`'s optional top-level `getRowLabel`, at the root and at
 * its source path, and three optional fields that only add:
 * `AgentRowScope`'s `isLabelChecked`, the row descriptor's
 * `isLabelChecked`, and the snapshot entry's `isRowWithheld`.
 * `useAgentRegistry` keeps the exact type 3.0.0 published, though it
 * has a module of its own, and the row scope now brings its work
 * through the provider; `phase4Consumer.tsx` pins the row scope's
 * return type against the published packages and this head. The new
 * fields exist only at this head, so `publishedTypes.test.ts`
 * compiles this file against the head alone. Each type is pinned
 * exactly, so a change to one is a decision, not an accident, once it
 * publishes.
 */

import type {
  AgentRowDescriptor,
  AgentSnapshotEntry,
} from "@charcuterie/logic/agent"
import type { AgentRegistry } from "@charcuterie/logic/agent/react"
import {
  AgentRowScope,
  type AgentRowScopeProps,
  type useAgentRegistry,
} from "@charcuterie/logic/agent/react"
import {
  DataTable,
  type DataTableProps,
} from "@charcuterie/ui"
import type { DataTableProps as SourceDataTableProps } from "@charcuterie/ui/src/DataTable/DataTable.tsx"
import type { ReactNode } from "react"

type Member = { id: string; name: string }

/** `true` only when `Actual` and `Expected` are exactly one type. */
type IsExact<Actual, Expected> =
  (<Probe>() => Probe extends Actual ? 1 : 2) extends <
    Probe,
  >() => Probe extends Expected ? 1 : 2
    ? true
    : false

export const arePhase5dTypesExact: [
  IsExact<
    DataTableProps<Member>["getRowLabel"],
    ((row: Member) => string) | undefined
  >,
  IsExact<
    SourceDataTableProps<Member>["getRowLabel"],
    ((row: Member) => string) | undefined
  >,
  IsExact<
    typeof useAgentRegistry,
    () => AgentRegistry | null
  >,
  IsExact<
    AgentRowScopeProps,
    {
      children?: ReactNode
      isLabelChecked?: boolean
      rowKey: string
      rowLabel?: string
    }
  >,
  IsExact<
    AgentRowDescriptor["isLabelChecked"],
    boolean | undefined
  >,
  IsExact<
    AgentSnapshotEntry["isRowWithheld"],
    true | undefined
  >,
] = [true, true, true, true, true, true]

/** A members table that names its rows, as the benchmark's does. */
export const MembersTable = ({
  members,
}: {
  members: readonly Member[]
}): ReactNode => (
  <DataTable
    columns={[
      {
        header: "Name",
        key: "name",
        renderCell: (member) => member.name,
      },
    ]}
    getRowKey={(member) => member.id}
    getRowLabel={(member) => member.name}
    label="Members"
    rows={members}
  />
)

/** A row an app renders itself. */
export const AppRow = ({
  member,
}: {
  member: Member
}): ReactNode => (
  <AgentRowScope rowKey={member.id} rowLabel={member.name}>
    {member.name}
  </AgentRowScope>
)
