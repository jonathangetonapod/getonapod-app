import { createContext, useContext } from 'react'

export interface WorkingClientSelection {
  /** The header's working client, lower-cased, or null for all clients. */
  workingClientId: string | null
  /** Choose a working client exactly as the header does, or clear it with null. */
  setWorkingClient: (clientId: string | null) => void
}

const NO_SELECTION: WorkingClientSelection = { workingClientId: null, setWorkingClient: () => undefined }

export const WorkingClientContext = createContext<WorkingClientSelection | null>(null)

/**
 * The working client the shell holds, for a page that offers "set as working
 * client" on its own rows. Outside the shell there is nothing to set.
 */
export function useWorkingClientSelection(): WorkingClientSelection {
  return useContext(WorkingClientContext) ?? NO_SELECTION
}
