export type LocalDate = string // 'YYYY-MM-DD'
export type SubjectType = 'check' | 'quantity'
export interface GoalChange { from: LocalDate; goal: number | null }
export interface Subject { id: string; name: string; type: SubjectType; unit: string | null; goalHistory: GoalChange[]; sortOrder: number; createdAt: string; updatedAt: string; deletedAt: string | null }
export interface Entry { id: string; subjectId: string; date: LocalDate; value: number | null; isFireFilled: boolean; createdAt: string; updatedAt: string; deletedAt: string | null }
// Present when the doc belongs to an account. Dirty rows changed here and are not confirmed by the server yet.
export interface SyncMeta { accountId: string; email: string; baseVersion: number; dirtySubjects: string[]; dirtyEntries: string[] }
export interface StreakDoc { schemaVersion: 1; mode: 'guest'; subjects: Subject[]; entries: Entry[]; onboardingSeen: boolean; fireExplainerSeen: boolean; firstUsedAt: string; lastExportedAt: string | null; nudgeDismissedAt: string | null; sync?: SyncMeta }
export interface UndoToken { subjectId: string; date: LocalDate; previous: Entry | null }
