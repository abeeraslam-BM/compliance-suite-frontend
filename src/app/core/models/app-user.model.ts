/**
 * The signed-in user, as the identity service describes them (`GET /auth/me/profile`).
 *
 * Access is decided by permission codes (`SCREEN:ACTION`), never by role names: the gateway checks
 * the same codes on every call, and roles are bundles that change over time. The app tests the
 * codes in `PERMISSIONS`; a screen or button with a code the user does not hold is not shown.
 */
export interface UserSession {
    userId: string;
    name: string;
    email: string | null;
    department: string | null;
    designation: string | null;
    /** Role keys, for display only (for example `officer`, `admin`). */
    roles: string[];
    /** Permission codes the user holds. */
    permissions: string[];
}

/** The permission codes the front end tests. Same strings as the gateway's route files. */
export const PERMISSIONS = {
    overviewView: 'SUITE.OVERVIEW:VIEW',
    usersView: 'SUITE.USERS:VIEW',
    usersEdit: 'SUITE.USERS:EDIT',
    settingsEdit: 'SUITE.SETTINGS:EDIT',
    healthView: 'SUITE.HEALTH:VIEW',

    uc2LibraryView: 'UC2.LIBRARY:VIEW',
    uc2LibraryExport: 'UC2.LIBRARY:EXPORT',
    uc2ChangeApprove: 'UC2.CHANGE:APPROVE',
    uc2RegulationAdd: 'UC2.REGULATION:ADD',
    uc2RegulationEdit: 'UC2.REGULATION:EDIT',
    uc2SyncEdit: 'UC2.SYNC:EDIT',
    uc2SchedulerView: 'UC2.SCHEDULER:VIEW',

    uc15AnalysisView: 'UC15.ANALYSIS:VIEW',
    uc15AnalysisAdd: 'UC15.ANALYSIS:ADD',
    uc15AnalysisEdit: 'UC15.ANALYSIS:EDIT',
    uc15AnalysisExport: 'UC15.ANALYSIS:EXPORT',
    uc15ServiceEdit: 'UC15.SERVICE:EDIT',
    uc15CorrectionAdd: 'UC15.CORRECTION:ADD',
    uc15CorrectionApprove: 'UC15.CORRECTION:APPROVE',

    uc108PolicyView: 'UC108.POLICY:VIEW',
    uc108PolicyAdd: 'UC108.POLICY:ADD',
    uc108CheckAdd: 'UC108.CHECK:ADD',
    uc108AskAdd: 'UC108.ASK:ADD',
    uc108FindingEdit: 'UC108.FINDING:EDIT',
    uc108ScoringEdit: 'UC108.SCORING:EDIT',
    uc108MappingEdit: 'UC108.MAPPING:EDIT',
    uc108TemplateEdit: 'UC108.TEMPLATE:EDIT',
    uc108InboxEdit: 'UC108.INBOX:EDIT',
    uc108AuditView: 'UC108.AUDIT:VIEW'
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
